<script lang="ts">
	import KeyRoundIcon from "@lucide/svelte/icons/key-round";
	import * as Alert from "#lib/components/ui/alert/index.js";
	import { Button } from "#lib/components/ui/button/index.js";
	import { m } from "#lib/i18n/index.js";
	import { resolve } from "$app/paths";

	let { class: className = "" }: { class?: string } = $props();
</script>

<Alert.Root class={className}>
	<KeyRoundIcon />
	<Alert.Title>{m.person_tmdb_alert_title()}</Alert.Title>
	<Alert.Description class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
		<span>{m.person_tmdb_alert_body()}</span>
		<Button
			href={resolve("settings/integrations")}
			variant="outline"
			size="sm"
			class="w-fit shrink-0"
		>
			{m.person_tmdb_alert_action()}
		</Button>
	</Alert.Description>
</Alert.Root>
