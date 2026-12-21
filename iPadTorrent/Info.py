from pathlib import Path
import plistlib, zipfile, shutil

VERSION = "0.4.0"
BUILD = "4"
BUNDLE = "local.kamil.padtorrent"

root = Path("obj/torrent-package")
if root.exists():
    shutil.rmtree(root)
app = root / "Payload/PadTorrent.app"
app.mkdir(parents=True)
shutil.copy2("obj/PadTorrent", app / "PadTorrent")
frameworks = Path("obj/Frameworks")
if frameworks.exists():
    shutil.copytree(frameworks, app / "Frameworks", symlinks=True)
info = dict(
    CFBundleExecutable='PadTorrent',
    CFBundlePackageType='APPL',
    CFBundleInfoDictionaryVersion='6.0',
    CFBundleIdentifier=BUNDLE,
    CFBundleName='PadTorrent',
    CFBundleDisplayName='PadTorrent',
    CFBundleShortVersionString=VERSION,
    CFBundleVersion=BUILD,
    CFBundleDevelopmentRegion='en',
    CFBundleSupportedPlatforms=['iPhoneOS'],
    MinimumOSVersion='18.0',
    UIDeviceFamily=[1,2],
    UIRequiredDeviceCapabilities=['arm64'],
    LSRequiresIPhoneOS=True,
    UIFileSharingEnabled=True,
    LSSupportsOpeningDocumentsInPlace=True,
    NSLocalNetworkUsageDescription='PadTorrent can discover and connect to BitTorrent peers on your local network.',
    UILaunchScreen={},
    NSAppTransportSecurity={'NSAllowsArbitraryLoadsInWebContent': True},
    UIApplicationSceneManifest={'UIApplicationSupportsMultipleScenes': False, 'UISceneConfigurations': {}},
    # Background transfers: silent audio keep-alive and the iPadOS 26 continued processing task.
    UIBackgroundModes=['audio', 'processing'],
    BGTaskSchedulerPermittedIdentifiers=[BUNDLE + '.transfers'],
    CFBundleURLTypes=[{"CFBundleURLName":BUNDLE + ".magnet","CFBundleURLSchemes":["magnet", "padtorrent"]}],
    CFBundleDocumentTypes=[{
        'CFBundleTypeName':'BitTorrent file',
        'CFBundleTypeRole':'Viewer',
        'LSHandlerRank':'Alternate',
        'LSItemContentTypes':['org.bittorrent.torrent'],
    }, {
        'CFBundleTypeName':'Video',
        'CFBundleTypeRole':'Viewer',
        'LSHandlerRank':'Alternate',
        'LSItemContentTypes':['public.movie', 'public.audiovisual-content', 'org.matroska.mkv', 'public.avi'],
    }],
    UTImportedTypeDeclarations=[{
        'UTTypeIdentifier':'org.bittorrent.torrent',
        'UTTypeDescription':'BitTorrent file',
        'UTTypeConformsTo':['public.data'],
        'UTTypeTagSpecification':{'public.filename-extension':['torrent'],'public.mime-type':['application/x-bittorrent']},
    }, {
        'UTTypeIdentifier':'org.matroska.mkv',
        'UTTypeDescription':'Matroska video',
        'UTTypeConformsTo':['public.movie'],
        'UTTypeTagSpecification':{'public.filename-extension':['mkv'],'public.mime-type':['video/x-matroska']},
    }],
    UISupportedInterfaceOrientations=['UIInterfaceOrientationPortrait','UIInterfaceOrientationLandscapeLeft','UIInterfaceOrientationLandscapeRight'],
    **{'UISupportedInterfaceOrientations~ipad': ['UIInterfaceOrientationPortrait','UIInterfaceOrientationPortraitUpsideDown','UIInterfaceOrientationLandscapeLeft','UIInterfaceOrientationLandscapeRight']},
)
for icon in Path('iPadTorrent/Icons').glob('*.png'):
    shutil.copy2(icon,app/icon.name)
info['CFBundleIcons']={'CFBundlePrimaryIcon':{'CFBundleIconFiles':['Icon60'],'UIPrerenderedIcon':True}}
info['CFBundleIcons~ipad']={'CFBundlePrimaryIcon':{'CFBundleIconFiles':['Icon76','Icon83.5'],'UIPrerenderedIcon':True}}
notices = Path("iPadTorrent/THIRD-PARTY-NOTICES.txt").read_text(errors="replace")
vlc_license = Path("obj/vlckit/COPYING.txt")
vlc_version = Path("obj/vlckit/version.txt")
if vlc_license.exists():
    version = vlc_version.read_text().strip() if vlc_version.exists() else ""
    notices += f"\n\nMobileVLCKit {version} (VideoLAN) · LGPL-2.1-or-later\n\n" + vlc_license.read_text(errors="replace")
(app / "THIRD-PARTY-NOTICES.txt").write_text(notices)

def archive(filename):
    with zipfile.ZipFile(filename, "w", zipfile.ZIP_DEFLATED) as z:
        for item in sorted(app.rglob("*")):
            if item.is_symlink():
                info_entry = zipfile.ZipInfo(str(item.relative_to(root)))
                info_entry.external_attr = 0o120777 << 16
                z.writestr(info_entry, str(item.readlink()))
            elif item.is_file():
                z.write(item, item.relative_to(root))

info["NSSupportsLiveActivities"] = False
(app / "Info.plist").write_bytes(plistlib.dumps(info, fmt=plistlib.FMT_BINARY))
archive(f"PadTorrent-{VERSION}-no-activity-unsigned.ipa")

widget = app / "PlugIns/PadTorrentActivity.appex"
widget.mkdir(parents=True)
shutil.copy2("obj/PadTorrentActivity", widget / "PadTorrentActivity")
extension = {
    key: info[key] for key in ["CFBundleInfoDictionaryVersion", "CFBundleSupportedPlatforms",
                              "CFBundleVersion", "CFBundleShortVersionString", "MinimumOSVersion", "UIDeviceFamily"]
}
extension.update(
    CFBundleExecutable="PadTorrentActivity",
    CFBundlePackageType="XPC!",
    CFBundleIdentifier=info["CFBundleIdentifier"] + ".activity",
    CFBundleDisplayName="PadTorrent",
    CFBundleName="PadTorrentActivity",
    NSExtension={"NSExtensionPointIdentifier": "com.apple.widgetkit-extension"},
)
(widget / "Info.plist").write_bytes(plistlib.dumps(extension, fmt=plistlib.FMT_BINARY))
info["NSSupportsLiveActivities"] = True
(app / "Info.plist").write_bytes(plistlib.dumps(info, fmt=plistlib.FMT_BINARY))
archive(f"PadTorrent-{VERSION}-unsigned.ipa")
