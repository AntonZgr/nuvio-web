import {
	isLocked,
	isServerTranscodeSettingEnabled,
	listAllowlist,
} from "#lib/admin/admin-data.js";
import { pullBackendRequests } from "#lib/admin/backends-data.js";
import {
	activePerDay,
	mostSavedTitles,
	newAccountsPerDay,
	savesPerDay,
	signInsPerDay,
	statsOverview,
	topTitles,
	watchPerDay,
	weeklyNewAndReturning,
} from "#lib/admin/stats-data.js";
import { BUILT_IN_BACKEND } from "#lib/backend/tokens.js";
import { requireAdmin } from "#lib/server/guards.js";
import { probeFfmpegBinaries } from "#lib/server/transcode.js";
import { ADMIN_NOTIFICATIONS } from "#lib/services/admin-notifier.service.js";
import { ADMIN, CACHE, DATABASE, LOGGER } from "#lib/services/index.js";
import type { Logger } from "#lib/services/logger.service.js";
import { MAILER_SERVICE } from "#lib/services/mailer.service.js";
import { pullShellSettings } from "#lib/settings/settings-data.js";
import type { PageServerLoad } from "./$types";

type Defer = <T>(
	block: string,
	compute: () => T | Promise<T>,
	fallback: T,
) => Promise<T>;

// bun:sqlite is synchronous: one macrotask per block lets the page, and other
// requests, go out between two queries.
function blockQueue(logger: Logger): Defer {
	let last: Promise<unknown> = Promise.resolve();
	return (block, compute, fallback) => {
		const result = last
			.then(() => new Promise<void>((resolve) => setImmediate(resolve)))
			.then(compute)
			.catch((cause: unknown) => {
				logger.error("Admin block failed", { block, error: cause });
				return fallback;
			});
		last = result;
		return result;
	};
}

export const load: PageServerLoad = ({ parent, fetch }) => {
	const { event, email } = requireAdmin();
	const { locals } = event;
	// Resolved here: the request scope is disposed before the blocks run.
	const services = locals.services;
	const db = services.get(DATABASE).connect();
	const notifications = services.get(ADMIN_NOTIFICATIONS);
	const mailer = services.get(MAILER_SERVICE);
	const builtIn = services.get(BUILT_IN_BACKEND);
	const cache = services.get(CACHE);
	const logger = services.get(LOGGER).scoped("Admin");
	const defer = blockQueue(logger);

	async function pullTheme() {
		const { profiles, profileId, pinVerified, accountKey } = await parent();
		const profile = profiles.find((entry) => entry.profile_index === profileId);
		if (
			!profile ||
			profileId === null ||
			(profile.pin_enabled && !pinVerified)
		) {
			return null;
		}
		const { ui } = await pullShellSettings(
			locals.nuvio.withFetch(fetch),
			cache,
			accountKey,
			profileId,
		);
		return { ui, profileKey: profile.id };
	}

	return {
		locked: isLocked(db),
		serverTranscodeEnabled: isServerTranscodeSettingEnabled(db),
		allowlist: listAllowlist(db),
		admins: [...services.get(ADMIN).emails],
		theme: pullTheme().catch(() => null),
		// In the order they run: cheap ones first.
		notifications: defer(
			"notifications",
			() => ({
				items: notifications.list(email),
				emailEnabled: notifications.emailEnabled(email),
			}),
			{ items: [], emailEnabled: false },
		),
		smtp: defer("smtp", () => mailer.settings(), null),
		builtIn: defer(
			"builtIn",
			() => builtIn.summary(event.url.origin, email),
			null,
		),
		backends: defer("backends", () => pullBackendRequests(db), {
			customAllowed: false,
			defaultUrl: "",
			defaultKey: "",
			seen: [],
		}),
		overview: defer("overview", () => statsOverview(db), null),
		weeks: defer("weeks", () => weeklyNewAndReturning(db), []),
		activeDays: defer("activeDays", () => activePerDay(db), []),
		signInDays: defer("signInDays", () => signInsPerDay(db), []),
		newAccountDays: defer("newAccountDays", () => newAccountsPerDay(db), []),
		topTitles: defer("topTitles", () => topTitles(db), []),
		saveDays: defer("saveDays", () => savesPerDay(db), []),
		watchDays: defer("watchDays", () => watchPerDay(db), {
			plays: [],
			hours: [],
		}),
		savedTitles: defer("savedTitles", () => mostSavedTitles(db), []),
		ffmpegAvailable: defer("ffmpeg", () => probeFfmpegBinaries(), false),
	};
};
