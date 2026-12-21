import Foundation

@main struct SubtitleSmoke {
    static func main() throws {
        let srt = """
        1
        00:00:01,350 --> 00:00:02,800
        Příliš žluťoučký kůň
        <i>České titulky</i>

        2
        00:00:03,000 --> 00:00:06,000
        Ahoj &amp; dobrý den.
        """
        let data = Data(srt.replacingOccurrences(of: "\n", with: "\r\n").utf8)
        let track = try SubtitleTrack(data: data)
        precondition(track.cues.count == 2)
        precondition(track.caption(at: 1.349).isEmpty)
        precondition(track.caption(at: 1.350) == "Příliš žluťoučký kůň\nČeské titulky")
        precondition(track.caption(at: 2.800).isEmpty)
        precondition(track.caption(at: 3.2) == "Ahoj & dobrý den.")
        let vtt = "WEBVTT\n\n01:02.500 --> 01:04.800 align:start\nPříběh."
        let web = try SubtitleTrack(data: Data(vtt.utf8))
        precondition(web.caption(at: 62.5) == "Příběh.")
        let unicode = try SubtitleTrack(data: srt.data(using: .utf16)!)
        precondition(unicode.cues == track.cues)
        do {
            _ = try SubtitleTrack(data: Data("bad".utf8))
            preconditionFailure("Accepted invalid captions")
        } catch SubtitleError.unreadable {
        }
        print("PASS SRT, WebVTT, Czech characters, BOM and playback timing")
    }
}
