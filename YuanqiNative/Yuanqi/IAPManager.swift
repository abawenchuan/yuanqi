import Foundation
import StoreKit

enum IAPResult {
    case success(String)      // 收据/token，交给服务端验单
    case cancelled
    case pending
    case failed(String)
}

final class IAPManager {
    static let shared = IAPManager()

    private let productIDs: Set<String> = ["yuanqi.lifetime"]
    private var cachedProducts: [Product] = []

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
    func buy(_ pid: String, completion: @escaping (IAPResult) -> Void) {
        Task {
            do {
                var product = cachedProducts.first { $0.id == pid }
                if product == nil {
                    let found = try await Product.products(for: [pid])
                    product = found.first
                }
                guard let p = product else {
                    DispatchQueue.main.async { completion(.failed("product not found")) }
                    return
                }
                let result = try await p.purchase()
                switch result {
                case .success(let verification):
                    // JWS 收据挂在 verification 上，不是 transaction 上
                    let token = verification.jwsRepresentation
                    switch verification {
                    case .verified(let transaction):
                        // JWS 收据作为 token，服务端 /billing/apple 验单
                        await transaction.finish()
                        DispatchQueue.main.async { completion(.success(token)) }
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

    // MARK: - 恢复购买
    func restore(completion: @escaping ([[String: Any]]) -> Void) {
        Task {
            var items: [[String: Any]] = []
            for await result in Transaction.currentEntitlements {
                if case .verified(let transaction) = result,
                   productIDs.contains(transaction.productID) {
                    items.append([
                        "productid": transaction.productID,
                        "transactionReceipt": result.jwsRepresentation,
                        "products": [transaction.productID]
                    ])
                }
            }
            DispatchQueue.main.async { completion(items) }
        }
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
