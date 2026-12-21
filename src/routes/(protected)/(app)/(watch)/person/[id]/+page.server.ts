import { getAddonClient } from "#lib/addons/server.js";
import { getLocale } from "#lib/i18n/index.js";
import { pinnedFetch } from "#lib/server/safe-fetch.js";
import { CACHE } from "#lib/services/index.js";
import { pullPersonDetail } from "#lib/watch/person-data.js";
import type { PageServerLoad } from "./$types";

function parseFromParam(
	raw: string | null,
): { type: string; id: string } | null {
	if (!raw) {
		return null;
	}
	const match = /^(movie|series):(.+)$/.exec(raw.trim());
	if (!match) {
		return null;
	}
	const id = match[2].trim();
	return id ? { type: match[1], id } : null;
}

export const load: PageServerLoad = ({ params, url, locals, parent }) => {
	const id = params.id;
	const hintName = url.searchParams.get("name")?.trim() || null;
	const preferCrew = url.searchParams.get("preferCrew") === "1";
	const from = parseFromParam(url.searchParams.get("from"));

	const addonsAndShell = Promise.all([
		getAddonClient().catch(() => null),
		parent().catch(() => null),
	]);

	const personStatus = addonsAndShell.then(([addons, shell]) => ({
		tmdbConfigured: Boolean(shell?.ui?.tmdbApiKey?.trim()),
		hasPersonAddon: Boolean(addons?.registry.hasPersonMetaProvider()),
	}));

	const person = addonsAndShell
		.then(([addons, shell]) =>
			pullPersonDetail({
				id,
				hintName,
				preferCrew,
				from,
				deps: {
					client: addons?.client ?? null,
					registry: addons?.registry ?? null,
					cache: locals.services.get(CACHE),
					fetchImpl: pinnedFetch,
					tmdbApiKey: shell?.ui?.tmdbApiKey?.trim() ?? "",
					language: getLocale(),
				},
			}),
		)
		.catch(() => null);

	return {
		id,
		hintName,
		preferCrew,
		person,
		personStatus,
	};
};
