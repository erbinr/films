import AVFoundation
import FilmsCore
import SwiftUI

/// Foto y video del recuento. Todo se crea en el iPhone.
enum StoryExport {
    /// Imágenes ya dibujadas de una tarjeta. Son de solo lectura, así que pueden ir a otro hilo.
    nonisolated struct Slide: @unchecked Sendable {
        let backdrop: CGImage
        let face: CGImage
        let popcorn: CGImage?
    }

    /// La tarjeta de resumen en PNG de 1080 × 1920.
    static func photo(_ story: Story, tone: Int, accent: Color, name: String) async throws -> URL {
        await loadPosters([story])
        let image = try draw(StoryCard(story: story, tone: tone), scale: 1080 / StoryCard.size.width, accent: accent)
        guard let data = UIImage(cgImage: image).pngData() else { throw CocoaError(.fileWriteUnknown) }
        let url = URL.temporaryDirectory.appending(path: "\(name).png")
        try data.write(to: url)
        return url
    }

    /// Video vertical de 720 × 1280, tres segundos por tarjeta.
    static func video(_ stories: [Story], accent: Color, progress: @escaping (Double) -> Void) async throws -> URL {
        await loadPosters(stories)
        let scale = 720 / StoryCard.size.width
        let popcorn = try draw(PopcornShape().frame(width: 32, height: 32), scale: 4, accent: accent)
        var slides: [Slide] = []
        for (at, story) in stories.enumerated() {
            let falls = if case .total = story { true } else { false }
            slides.append(Slide(
                backdrop: try draw(StoryBackdrop(tone: at).frame(width: StoryCard.size.width, height: StoryCard.size.height), scale: scale, accent: accent),
                face: try draw(StoryFace(story: story), scale: scale, accent: accent),
                popcorn: falls ? popcorn : nil))
            await Task.yield()
        }
        let url = URL.temporaryDirectory.appending(path: "films-recuento.mp4")
        try? FileManager.default.removeItem(at: url)
        let (updates, feed) = AsyncStream.makeStream(of: Double.self)
        let done = slides
        let work = Task {
            defer { feed.finish() }
            try await Movie720.write(done, to: url) { feed.yield($0) }
        }
        for await share in updates { progress(share) }
        try await work.value
        return url
    }

    private static func loadPosters(_ stories: [Story]) async {
        let urls = Set(stories.flatMap(\.posters)).compactMap { posterURL($0, size: .card) }
        await withTaskGroup(of: Void.self) { group in
            for url in urls { group.addTask { _ = await ImageLoader.load(url) } }
        }
    }

    private static func draw(_ view: some View, scale: CGFloat, accent: Color) throws -> CGImage {
        let renderer = ImageRenderer(content: view.environment(\.accent, accent).environment(\.colorScheme, .dark))
        renderer.scale = scale
        guard let image = renderer.cgImage else { throw CocoaError(.fileWriteUnknown) }
        return image
    }
}

/// Escribe las tarjetas en H.264, cuadro a cuadro.
private nonisolated enum Movie720 {
    static let (width, height, fps, seconds) = (720, 1280, 30, 3.0)

    @concurrent static func write(_ slides: [StoryExport.Slide], to url: URL, progress: @Sendable (Double) -> Void) async throws {
        let writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
        let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
            AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: width, AVVideoHeightKey: height,
            AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 6_000_000],
        ])
        input.expectsMediaDataInRealTime = false
        let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
            kCVPixelBufferWidthKey as String: width, kCVPixelBufferHeightKey as String: height,
        ])
        writer.add(input)
        guard writer.startWriting() else { throw writer.error ?? CocoaError(.fileWriteUnknown) }
        writer.startSession(atSourceTime: .zero)
        let perCard = Int(seconds * Double(fps))
        let total = slides.count * perCard
        for frame in 0..<total {
            try Task.checkCancellation()
            while !input.isReadyForMoreMediaData {
                guard writer.status == .writing else { throw writer.error ?? CocoaError(.fileWriteUnknown) }
                try await Task.sleep(for: .milliseconds(5))
            }
            var buffer: CVPixelBuffer?
            guard let pool = adaptor.pixelBufferPool, CVPixelBufferPoolCreatePixelBuffer(nil, pool, &buffer) == kCVReturnSuccess, let buffer else {
                throw CocoaError(.fileWriteUnknown)
            }
            draw(slides, card: frame / perCard, time: Double(frame % perCard) / Double(fps), on: buffer)
            guard adaptor.append(buffer, withPresentationTime: CMTime(value: Int64(frame), timescale: Int32(fps))) else {
                throw writer.error ?? CocoaError(.fileWriteUnknown)
            }
            if frame % 10 == 0 { progress(Double(frame) / Double(total)) }
        }
        input.markAsFinished()
        await writer.finishWriting()
        guard writer.status == .completed else { throw writer.error ?? CocoaError(.fileWriteUnknown) }
    }

    private static func draw(_ slides: [StoryExport.Slide], card: Int, time: Double, on buffer: CVPixelBuffer) {
        CVPixelBufferLockBaseAddress(buffer, [])
        defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
        guard let context = CGContext(
            data: CVPixelBufferGetBaseAddress(buffer), width: width, height: height, bitsPerComponent: 8,
            bytesPerRow: CVPixelBufferGetBytesPerRow(buffer), space: CGColorSpace(name: CGColorSpace.sRGB)!,
            bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) else { return }
        let slide = slides[card]
        let full = CGRect(x: 0, y: 0, width: width, height: height)
        context.draw(slide.backdrop, in: full)
        if let popcorn = slide.popcorn {
            let scale = Double(width) / 288
            for kernel in Kernel.all {
                let spot = kernel.at(time, in: CGSize(width: 288, height: 512))
                let side = kernel.size * scale
                context.saveGState()
                // El origen de CoreGraphics está abajo.
                context.translateBy(x: spot.x * scale, y: Double(height) - spot.y * scale)
                context.rotate(by: -spot.turn)
                context.setAlpha(kernel.opacity)
                context.draw(popcorn, in: CGRect(x: -side / 2, y: -side / 2, width: side, height: side))
                context.restoreGState()
            }
        }
        // Cada tarjeta entra subiendo un poco y se va fundiendo.
        let enter = 1 - pow(1 - min(1, time / 0.5), 3)
        let leave = min(1, (seconds - time) / 0.25)
        context.setAlpha(enter * (card == slides.count - 1 ? 1 : leave))
        context.draw(slide.face, in: full.offsetBy(dx: 0, dy: -30 * (1 - enter)))
        // Progreso, como en las historias.
        let gap = 7.0
        let each = (Double(width) - 48 - gap * Double(slides.count - 1)) / Double(slides.count)
        for index in slides.indices {
            let share = index < card ? 1 : index == card ? time / seconds : 0
            let x = 24 + Double(index) * (each + gap)
            context.setAlpha(1)
            context.setFillColor(red: 0.95, green: 0.92, blue: 0.86, alpha: 0.25)
            context.fill(CGRect(x: x, y: Double(height) - 24, width: each, height: 4))
            context.setFillColor(red: 0.95, green: 0.92, blue: 0.86, alpha: 0.95)
            context.fill(CGRect(x: x, y: Double(height) - 24, width: each * share, height: 4))
        }
    }
}
