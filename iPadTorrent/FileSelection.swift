import SwiftUI

/// One folder or file in the torrent's file tree.
struct FileNode: Identifiable {
    let id: String
    let name: String
    var children: [FileNode]
    let file: TorrentFile?
    var indexes: [Int]
    var length: Int64
    var isFolder: Bool { file == nil }

    static func tree(_ files: [TorrentFile]) -> [FileNode] {
        let split = files.map { file in (file, file.Path.split(separator: "/").map(String.init)) }
        // Multi-file torrents put everything under the torrent name. Hide that level.
        var dropRoot = false
        if files.count > 1, let first = split.first?.1.first {
            dropRoot = split.allSatisfy { $0.1.count > 1 && $0.1.first == first }
        }
        final class Box {
            var folders: [String: Box] = [:]
            var files: [TorrentFile] = []
        }
        let root = Box()
        for (file, parts) in split {
            var components = dropRoot ? Array(parts.dropFirst()) : parts
            if components.isEmpty { components = [file.name] }
            var box = root
            for part in components.dropLast() {
                if let next = box.folders[part] { box = next } else {
                    let next = Box()
                    box.folders[part] = next
                    box = next
                }
            }
            box.files.append(file)
        }
        func build(_ box: Box, path: String) -> [FileNode] {
            var nodes: [FileNode] = []
            for (name, child) in box.folders {
                let id = path + "/" + name
                let children = build(child, path: id)
                nodes.append(FileNode(id: id, name: name, children: children, file: nil,
                                      indexes: children.flatMap(\.indexes),
                                      length: children.reduce(Int64(0)) { $0 + $1.length }))
            }
            nodes.sort { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
            let leaves = box.files.map { file in
                FileNode(id: "#\(file.Index)", name: file.name, children: [], file: file,
                         indexes: [file.Index], length: file.Length)
            }.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
            return nodes + leaves
        }
        return build(root, path: "")
    }
}

struct FileSelectionSheet: View {
    let title: String
    let files: [TorrentFile]
    let onConfirm: (Set<Int>) -> Void
    let onWatch: ((Set<Int>) -> Void)?
    let onCancel: () -> Void
    @State private var chosen: Set<Int>
    @State private var expanded: Set<String>
    @State private var filter = ""
    private let nodes: [FileNode]
    private let sizes: [Int: Int64]

    init(title: String, files: [TorrentFile], initial: Set<Int>, onConfirm: @escaping (Set<Int>) -> Void, onWatch: ((Set<Int>) -> Void)? = nil, onCancel: @escaping () -> Void) {
        self.title = title
        self.files = files
        self.onConfirm = onConfirm
        self.onWatch = onWatch
        self.onCancel = onCancel
        let valid = Set(files.map(\.Index))
        _chosen = State(initialValue: initial.intersection(valid))
        let tree = FileNode.tree(files)
        nodes = tree
        var sizes: [Int: Int64] = [:]
        for file in files { sizes[file.Index] = file.Length }
        self.sizes = sizes
        // Open the top level when there are only a few folders.
        let folders = tree.filter(\.isFolder)
        _expanded = State(initialValue: folders.count <= 3 ? Set(folders.map(\.id)) : [])
    }

    private var selectedSize: Int64 { chosen.reduce(Int64(0)) { $0 + (sizes[$1] ?? 0) } }
    private var totalSize: Int64 { files.reduce(Int64(0)) { $0 + $1.Length } }
    private var matches: [TorrentFile] {
        let query = filter.trimmingCharacters(in: .whitespaces)
        return files.filter { $0.Path.localizedCaseInsensitiveContains(query) }
            .sorted { $0.Path.localizedStandardCompare($1.Path) == .orderedAscending }
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    LabeledContent("Selected", value: "\(chosen.count) / \(files.count)")
                    LabeledContent("Size", value: bytes(Double(selectedSize)) + " / " + bytes(Double(totalSize)))
                    HStack(spacing: 10) {
                        Button("All") { chosen = Set(files.map(\.Index)) }
                        Button("None") { chosen = [] }
                        Button("Videos only") {
                            chosen = Set(files.filter { videoExtensions.contains(($0.Path as NSString).pathExtension.lowercased()) }.map(\.Index))
                        }
                    }.buttonStyle(.bordered).controlSize(.small)
                }
                if filter.trimmingCharacters(in: .whitespaces).isEmpty {
                    Section(title) {
                        ForEach(nodes) { node in
                            NodeRow(node: node, chosen: $chosen, expanded: $expanded)
                        }
                    }
                } else {
                    Section("Matches") {
                        ForEach(matches.prefix(500), id: \.Index) { file in
                            CheckRow(name: file.Path, detail: bytes(Double(file.Length)), symbol: "doc",
                                     state: chosen.contains(file.Index) ? .on : .off) {
                                if chosen.contains(file.Index) { chosen.remove(file.Index) } else { chosen.insert(file.Index) }
                            }
                        }
                    }
                }
            }
            .searchable(text: $filter, prompt: "Filter files")
            .navigationTitle("Choose files")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel", action: onCancel) }
                if let onWatch {
                    ToolbarItem(placement: .primaryAction) {
                        Button("Watch now", systemImage: "play.fill") { onWatch(chosen) }.labelStyle(.titleAndIcon).disabled(chosen.isEmpty)
                    }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Download") { onConfirm(chosen) }.disabled(chosen.isEmpty).bold()
                }
            }
        }
    }
}

enum CheckState { case off, partial, on }

private struct CheckRow: View {
    let name: String
    let detail: String
    let symbol: String
    let state: CheckState
    let toggle: () -> Void
    var body: some View {
        HStack(spacing: 12) {
            Button(action: toggle) {
                Image(systemName: state == .on ? "checkmark.circle.fill" : state == .partial ? "minus.circle.fill" : "circle")
                    .font(.title3)
                    .foregroundStyle(state == .off ? Color.secondary : Color.teal)
            }.buttonStyle(.borderless)
            Image(systemName: symbol).foregroundStyle(.secondary)
            Text(name).lineLimit(2)
            Spacer(minLength: 8)
            Text(detail).font(.caption.monospacedDigit()).foregroundStyle(.secondary)
        }
        .contentShape(Rectangle())
    }
}

private struct NodeRow: View {
    let node: FileNode
    @Binding var chosen: Set<Int>
    @Binding var expanded: Set<String>

    private var state: CheckState {
        let picked = node.indexes.filter { chosen.contains($0) }.count
        if picked == 0 { return .off }
        return picked == node.indexes.count ? .on : .partial
    }
    private func toggle() {
        if state == .on { chosen.subtract(node.indexes) } else { chosen.formUnion(node.indexes) }
    }

    var body: some View {
        if node.isFolder {
            DisclosureGroup(isExpanded: Binding(
                get: { expanded.contains(node.id) },
                set: { open in if open { expanded.insert(node.id) } else { expanded.remove(node.id) } }
            )) {
                ForEach(node.children) { child in
                    NodeRow(node: child, chosen: $chosen, expanded: $expanded)
                }
            } label: {
                CheckRow(name: node.name, detail: "\(node.indexes.count) · " + bytes(Double(node.length)),
                         symbol: "folder", state: state, toggle: toggle)
            }
        } else {
            CheckRow(name: node.name, detail: bytes(Double(node.length)),
                     symbol: isVideo(URL(fileURLWithPath: node.name)) ? "film" : "doc",
                     state: state, toggle: toggle)
        }
    }
}
