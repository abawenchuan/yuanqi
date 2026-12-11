import Foundation
import StoreKit

/// 一笔已验证交易的可审计信息。
/// token 是 StoreKit 2 的 JWS 签名交易，只在本机使用（记录 / 排查）。
/// 本产品不设服务端账号，收据不上传、不落库。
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
            "acknowledged": true
        ]
    }
}

enum IAPResult {
    case success(IAPPurchase)  // 设备侧校验通过，交易已结算
    case cancelled
    case pending
    case failed(String)
}

/// 内购管理器：一次性买断（非消耗型）。
///
/// 权威口径（免注册方案）：
/// · 解锁 = StoreKit 的 `Transaction.currentEntitlements` 里存在本商品；
/// · 收据不上传服务端，本机校验通过即 `finish()`，不留未结算交易；
/// · 换机 / 重装靠同一 Apple ID，`restore` 前先 `AppStore.sync()` 主动同步；
/// · 常驻监听 `Transaction.updates`，Ask to Buy 通过、家庭共享、退款都能即时反映。
final class IAPManager {
    static let shared = IAPManager()

    /// 权益可能变化的回调（购买 / 恢复 / 交易状态更新 / 退款）。
    /// 由界面层接到「重新查询 currentEntitlements 并刷新 UI」。
    var onEntitlementChange: (() -> Void)?

    private let productIDs: Set<String> = ["yuanqi.lifetime"]
    private var cachedProducts: [Product] = []
    private var listenerTask: Task<Void, Never>?
    private let listenerLock = NSLock()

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
    /// 设备侧校验通过即结算：非消耗型商品的解锁权威是 Apple 的权益记录，
    /// 不依赖服务端回执，因此不存在「钱扣了但没开通」的等待窗口。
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
                        // 校验通过 → 立刻结算，清掉队列里的未完成交易
                        await transaction.finish()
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

    // MARK: - 交易状态常驻监听
    /// 覆盖「购买途中被系统接管」的场景：Ask to Buy 家长批准、家庭共享、退款撤销。
    /// 老版本漏了这一步，这些情况下权益要等下次冷启动才更新。
    func startListening() {
        listenerLock.lock()
        if listenerTask != nil {
            listenerLock.unlock()
            return
        }
        let task = Task { [weak self] in
            for await result in Transaction.updates {
                guard let self = self else { return }
                if case .verified(let t) = result, self.productIDs.contains(t.productID) {
                    await t.finish()
                    DispatchQueue.main.async { self.onEntitlementChange?() }
                }
            }
        }
        listenerTask = task
        listenerLock.unlock()
    }

    // MARK: - 启动补单
    /// 上次付款成功后进程被杀 / 崩溃，交易会留在 unfinished 队列。
    /// 启动时把它们交付给界面确认一次权益，随后结算，避免队列越积越多。
    func replayUnfinished(deliver: @escaping ([String: Any]) -> Void) {
        Task {
            for await result in Transaction.unfinished {
                guard case .verified(let t) = result, productIDs.contains(t.productID) else { continue }
                let purchase = IAPPurchase(
                    token: result.jwsRepresentation,
                    transactionId: String(t.id),
                    productId: t.productID
                )
                DispatchQueue.main.async { deliver(purchase.toDict()) }
                await t.finish()
            }
            DispatchQueue.main.async { [weak self] in self?.onEntitlementChange?() }
        }
    }

    // MARK: - 买断状态（免注册权威来源）
    /// 用 StoreKit 2 的 currentEntitlements 判断永久买断是否有效。
    /// 不依赖自建账号：换设备靠同一 Apple ID 恢复，退款后 entitlement 自动消失。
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
    /// 换机 / 重装后本机还没有权益缓存，必须先 `AppStore.sync()` 向 App Store 拉一次，
    /// 否则 currentEntitlements 可能是空的，用户点了「恢复购买」却没有反应。
    func restore(completion: @escaping ([[String: Any]]) -> Void) {
        Task {
            do {
                try await AppStore.sync()
            } catch {
                // 用户取消登录 / 网络失败：不阻断，继续用现有权益兜底
            }
            var items: [[String: Any]] = []
            for await result in Transaction.currentEntitlements {
                if case .verified(let transaction) = result,
                   productIDs.contains(transaction.productID) {
                    let purchase = IAPPurchase(
                        token: result.jwsRepresentation,
                        transactionId: String(transaction.id),
                        productId: transaction.productID
                    )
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
