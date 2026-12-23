#!/bin/bash
# Builds the unsigned PadTorrent IPA. Needs Xcode 26 (iOS 26 SDK), Go 1.24 and network access for VLCKit.
set -euo pipefail
cd "$(dirname "$0")/.."
project_root="$PWD"
mkdir -p obj
export IPAD_SDK="$(xcrun --sdk iphoneos --show-sdk-path)"
export PRISM_CLANG="$(xcrun --sdk iphoneos --find clang)"
export IPHONEOS_DEPLOYMENT_TARGET=18.0
echo "== $(xcodebuild -version | tr '\n' ' ')"
echo "== iPhoneOS SDK $(xcrun --sdk iphoneos --show-sdk-version)"
echo "== $(go version)"

echo "== VLCKit"
python3 iPadTorrent/fetch_vlckit.py obj/vlckit
vlc_dir="$project_root/obj/vlckit"
read -r -a vlc_link < "$vlc_dir/linkflags.txt" || true
vlc_kind="$(cat "$vlc_dir/kind.txt")"
rm -rf obj/Frameworks
extra_link=()
if [ "$vlc_kind" = "dynamic" ]; then
  mkdir -p obj/Frameworks
  cp -R "$vlc_dir/MobileVLCKit.framework" obj/Frameworks/
  extra_link+=(-Xlinker -rpath -Xlinker @executable_path/Frameworks)
fi
echo "VLCKit $(cat "$vlc_dir/version.txt") ($vlc_kind)"

echo "== Go engine"
(
 cd iPadTorrent/Engine
 GOOS=ios GOARCH=arm64 CGO_ENABLED=1 CC="$project_root/iPadTorrent/clang-ios" \
 go build -buildvcs=false -tags 'nosqlite disable_libutp' -trimpath -buildmode=c-archive -o "$project_root/obj/libPadTorrent.a" .
)
xcrun ranlib obj/libPadTorrent.a

echo "== App and extension"
command -v xcodegen >/dev/null || HOMEBREW_NO_AUTO_UPDATE=1 brew install xcodegen
(cd iPadTorrent && xcodegen generate --quiet)
rm -rf obj/products
for target in PadTorrent PadTorrentActivity; do
  xcodebuild -project iPadTorrent/PadTorrent.xcodeproj -target "$target" -configuration Release -sdk iphoneos \
    SYMROOT="$project_root/obj/products" OBJROOT="$project_root/obj/intermediates" VLC_LINK="${vlc_link[*]}" build > "obj/$target.log" 2>&1 \
    || { grep -E "error:|Undefined|ld:|\"_" "obj/$target.log" | sort -u | head -80; tail -25 "obj/$target.log"; exit 1; }
done
products="$project_root/obj/products/Release-iphoneos"
cp "$products/PadTorrent.app/PadTorrent" obj/PadTorrent
cp "$products/PadTorrentActivity.appex/PadTorrentActivity" obj/PadTorrentActivity
rm -rf obj/Metadata.appintents
cp -R "$products/PadTorrent.app/Metadata.appintents" obj/Metadata.appintents
xcrun strip -x obj/PadTorrent obj/PadTorrentActivity
codesign --remove-signature obj/PadTorrent || true
codesign --remove-signature obj/PadTorrentActivity || true

echo "== Package"
python3 iPadTorrent/Info.py
ls -la PadTorrent-*.ipa
