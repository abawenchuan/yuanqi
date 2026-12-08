import Foundation
import StoreKit

/// 一笔已验证交易的可审计信息。token 是 StoreKit 2 的 JWS 签名交易，
/// 服务端用它调 App Store Server API 做权威校验（不信任客户端内容）。
struct IAPPurchase {
    let token: String
    let transactionId: String
    let productId: String

    func toDict() -> [String: Any] {
        return [
            "transactionReceipt": token,
            "token": token,
            "transactionId": transactionId,
            "productIdentifier": productId,
            "products": [productId],
            // 严格模式：服务端确认前不要标记已结算
            "acknowledged": false
        ]
    }
}

enum IAPResult {
    case success(IAPPurchase)  // 服务端验单通过后由 H5 完成结算
    case cancelled
    case pending
    case failed(String)
}

final class IAPManager {
    static let shared = IAPManager()

    private let productIDs: Set<String> = ["yuanqi.lifetime"]
    private var cachedProducts: [Product] = []
    // 待结算交易：服务端确认前不 finish，避免"钱扣了但没开通"时丢单
    private var pending: [String: IAPPurchase] = [:]
    private let lock = NSLock()

    // MARK: - 本机购买记录（落盘）
    // 购买成功后把凭证写到 UserDefaults，作为"这台设备买过"的本地凭据；
    // 配合服务端收据校验使用。真正解锁权威仍是 StoreKit currentEntitlements，
    // 本地记录只做留存/对账，不单独作为解锁依据（防篡改）。
    private let localKey = "yuanqi.iap.localPurchases.v1"

    /// 读取本机已保存的购买凭证（transactionId / productId / token / 购买时间）。
    func localPurchases() -> [[String: Any]] {
        guard let arr = UserDefaults.standard.array(forKey: localKey) as? [[String: Any]] else {
            return []
        }
        return arr
    }

    /// 把一笔已验证交易写入本机记录（同一 transactionId 覆盖，不重复）。
    private func persistLocal(_ purchase: IAPPurchase) {
        var arr = localPurchases()
        if arr.contains(where: { ($0["transactionId"] as? String) == purchase.transactionId }) { return }
        arr.append([
            "transactionId": purchase.transactionId,
            "productId": purchase.productId,
            "token": purchase.token,
            "date": ISO8601DateFormatter().string(from: Date())
        ])
        UserDefaults.standard.set(arr, forKey: localKey)
    }

    // MARK: - 查商品
    func fetchProducts(completion: @escaping ([[String: Any]]) -> Void) {
        Task {
            do {
                let products = try await Product.products(for: productIDs)
                cachedProducts = products
                let arr: [[String: Any]] = products.map { p in
                    [
                        "productid": p.id,
                        "productIdentifier": p.id,
                        "localizedPrice": p.displayPrice,
                        "price": NSDecimalNumber(decimal: p.price)
                    ]
                }
                DispatchQueue.main.async { completion(arr) }
            } catch {
                DispatchQueue.main.async { completion([]) }
            }
        }
    }

    // MARK: - 购买
    /// 严格模式：设备侧验证通过后不立即 finish，先把 JWS 交给服务端验单；
    /// 只有 H5 收到 /billing/apple 成功回执后调用 finish(transactionId:) 才结算。
    func buy(_ pid: String, completion: @escaping (IAPResult) -> Void) {
        Task {
            do {
                guard let p = await resolveProduct(pid) else {
                    DispatchQueue.main.async { completion(.failed("product not found")) }
                    return
                }
                let result = try await p.purchase()
                switch result {
                case .success(let verification):
                    switch verification {
                    case .verified(let transaction):
                        let purchase = IAPPurchase(
                            token: verification.jwsRepresentation,
                            transactionId: String(transaction.id),
                            productId: transaction.productID
                        )
                        // 只缓存不 finish —— 服务端确认后再结算
                        self.remember(purchase)
                        self.persistLocal(purchase)   // 本机留购买凭证
                        DispatchQueue.main.async { completion(.success(purchase)) }
                    case .unverified(_, let error):
                        DispatchQueue.main.async { completion(.failed(error.localizedDescription)) }
                    }
                case .userCancelled:
                    DispatchQueue.main.async { completion(.cancelled) }
                case .pending:
                    DispatchQueue.main.async { completion(.pending) }
                @unknown default:
                    DispatchQueue.main.async { completion(.failed("unknown purchase result")) }
                }
            } catch {
                DispatchQueue.main.async { completion(.failed(error.localizedDescription)) }
            }
        }
    }

    // MARK: - 服务端确认后结算（finish）
    /// 只允许结算本会话缓存过的交易，防止伪造 transactionId 触发误结算。
    func finish(transactionId: String) {
        let target = transactionId.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !target.isEmpty else { return }
        lock.lock()
        let p = pending[target]
        pending.removeValue(forKey: target)
        lock.unlock()
        guard let purchase = p else { return }  // 非本会话交易：不结算
        Task {
            for await result in Transaction.unfinished {
                if case .verified(let t) = result,
                   String(t.id) == purchase.transactionId,
                   t.productID == purchase.productId {
                    await t.finish()
                    return
                }
            }
        }
    }

    // MARK: - 启动补单
    /// App 启动时把 unfinished 交易（上次付款成功但没走到服务端确认）重新投递，
    /// 由 H5 再走一遍严格验单；避免"扣款成功、用户没拿到会员"。
    func replayUnfinished(deliver: @escaping ([String: Any]) -> Void) {
        Task {
            for await result in Transaction.unfinished {
                guard case .verified(let t) = result, productIDs.contains(t.productID) else { continue }
                let purchase = IAPPurchase(
                    token: result.jwsRepresentation,
                    transactionId: String(t.id),
                    productId: t.productID
                )
                self.remember(purchase)
                self.persistLocal(purchase)   // 本机留购买凭证
                DispatchQueue.main.async { deliver(purchase.toDict()) }
            }
        }
    }

    // MARK: - 买断状态（免注册权威来源）
    /// 用 StoreKit 2 的 currentEntitlements 判断永久买断是否有效。
    /// 这是 Apple 官方口径：不依赖自建账号，换设备靠同一 Apple ID 恢复，
    /// 退款后 entitlement 自动消失 → 权限自动失效。
    func checkLifetime(completion: @escaping (Bool) -> Void) {
        Task {
            var unlocked = false
            for await result in Transaction.currentEntitlements {
                if case .verified(let t) = result, productIDs.contains(t.productID) {
                    unlocked = true
                    break
                }
            }
            DispatchQueue.main.async { completion(unlocked) }
        }
    }

    // MARK: - 恢复购买
    func restore(completion: @escaping ([[String: Any]]) -> Void) {
        Task {
            var items: [[String: Any]] = []
            for await result in Transaction.currentEntitlements {
                if case .verified(let transaction) = result,
                   productIDs.contains(transaction.productID) {
                    let purchase = IAPPurchase(
                        token: result.jwsRepresentation,
                        transactionId: String(transaction.id),
                        productId: transaction.productID
                    )
                    self.remember(purchase)
                    self.persistLocal(purchase)   // 恢复购买时也刷新本机凭证
                    items.append(purchase.toDict())
                }
            }
            DispatchQueue.main.async { completion(items) }
        }
    }

    // MARK: - 内部
    private func resolveProduct(_ pid: String) async -> Product? {
        if let p = cachedProducts.first(where: { $0.id == pid }) { return p }
        return try? await Product.products(for: [pid]).first
    }

    private func remember(_ purchase: IAPPurchase) {
        lock.lock()
        pending[purchase.transactionId] = purchase
        lock.unlock()
    }
}

// MARK: - 回传 JSON 构造
enum IAPBridge {
    static func billingJSON(type: String, data: Any?) -> String {
        var obj: [String: Any] = ["type": type]
        obj["data"] = data ?? NSNull()
        guard let jsonData = try? JSONSerialization.data(withJSONObject: obj, options: []),
              let json = String(data: jsonData, encoding: .utf8) else {
            return "window.__nativeBilling({});"
        }
        return "window.__nativeBilling(\(json));"
    }
}
