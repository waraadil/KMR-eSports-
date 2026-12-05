/**
 * APK release feed for the in-app update / what's-new notices.
 *
 * Bump on every Android release: put the new version first, upload the APK to
 * the matching GitHub release and update APK_DOWNLOAD_URL. The installed
 * version comes from the native shell (`App.getInfo().version`), so the web
 * app can compare it without any native change.
 */
export type AppRelease = {
  version: string;
  changes: string[];
};

/** Newest first. */
export const APP_RELEASES: AppRelease[] = [
  {
    version: "2.0.5",
    changes: [
      "Lobby countdown and T-5 reveal now compensate for a wrong device clock.",
      "Countdown notification shows the start time with maximum priority.",
    ],
  },
  {
    version: "2.0.4",
    changes: [
      "Lobby countdown notification improved: start time shown, max priority, still swaps to the room ID and password at T-5.",
    ],
  },
  {
    version: "2.0.3",
    changes: [
      "New splash screen: brand violet with the white K mark.",
      "New phone navigation: floating bottom dock with app-style transitions; the top bar is a plain minimal row.",
      "The menu now opens as a bottom sheet above the dock.",
    ],
  },
  {
    version: "2.0.2",
    changes: [
      "New brand mark: the white rounded-K on violet across the app icon, splash, navbar and footer.",
      "Profile pictures now show everywhere players appear: tournament registered players, standings, match results, recent winners, dashboard, results entry, match scoring, staff & roles, withdrawals and support.",
    ],
  },
  {
    version: "2.0.1",
    changes: [
      "Profiles: change your name, upload an avatar, edit your bio, colour and password.",
      "Avatars now appear in the navbar and on the leaderboard.",
      "Tournament start times are shown correctly in IST.",
      "Lobby: room details unlock 20 minutes before start and reveal 5 minutes before.",
      "Fixed stale or deleted tournaments appearing on list pages.",
      "New loading skeletons for tournaments and leaderboard.",
    ],
  },
];

export const APK_DOWNLOAD_URL =
  "https://github.com/waraadil/KMR-eSports-/releases/download/v2.0.5/KMR-eSports-2.0.5.apk";
export const RELEASES_URL = "https://github.com/waraadil/KMR-eSports-/releases";

/** Numeric semver compare; handles "1.0", "2.0.1" and junk segments. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

export function latestRelease(): AppRelease {
  return APP_RELEASES[0];
}

/** Releases strictly newer than `version`, newest first. */
export function releasesAfter(version: string): AppRelease[] {
  return APP_RELEASES.filter((r) => compareVersions(r.version, version) > 0).sort(
    (a, b) => compareVersions(b.version, a.version)
  );
}

/** The release entry for an exact version, if we know it. */
export function releaseFor(version: string): AppRelease | undefined {
  return APP_RELEASES.find((r) => compareVersions(r.version, version) === 0);
}
