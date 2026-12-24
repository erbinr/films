import SwiftUI
import UIKit

/// Imágenes con caché en memoria y en disco: TMDB las sirve con un año de validez.
enum ImageLoader {
    private static let memory: NSCache<NSURL, UIImage> = {
        let cache = NSCache<NSURL, UIImage>()
        cache.totalCostLimit = 120 << 20
        return cache
    }()

    private static let session: URLSession = {
        let config = URLSessionConfiguration.default
        config.urlCache = URLCache(memoryCapacity: 8 << 20, diskCapacity: 300 << 20, directory: .cachesDirectory.appending(path: "imagenes"))
        config.requestCachePolicy = .returnCacheDataElseLoad
        return URLSession(configuration: config)
    }()

    static func cached(_ url: URL) -> UIImage? { memory.object(forKey: url as NSURL) }

    static func load(_ url: URL) async -> UIImage? {
        if let image = cached(url) { return image }
        guard let (data, response) = try? await session.data(from: url),
              (response as? HTTPURLResponse)?.statusCode == 200,
              let image = await UIImage(data: data)?.byPreparingForDisplay()
        else { return nil }
        memory.setObject(image, forKey: url as NSURL, cost: Int(image.size.width * image.size.height * image.scale * image.scale * 4))
        return image
    }
}

struct RemoteImage<Placeholder: View>: View {
    let url: URL?
    var alignment: Alignment = .center
    @ViewBuilder var placeholder: Placeholder
    @State private var loaded: (url: URL, image: UIImage)?
    @State private var failed = false

    var body: some View {
        Color.butaca
            .overlay(alignment: alignment) {
                if let image {
                    Image(uiImage: image).resizable().scaledToFill()
                } else if url == nil || failed {
                    placeholder
                }
            }
            .clipped()
            .task(id: url) {
                failed = false
                guard let url, image == nil else { return }
                let result = await ImageLoader.load(url)
                guard !Task.isCancelled else { return }
                if let result { loaded = (url, result) } else { failed = true }
            }
    }

    private var image: UIImage? {
        guard let url else { return nil }
        return loaded?.url == url ? loaded?.image : ImageLoader.cached(url)
    }
}
