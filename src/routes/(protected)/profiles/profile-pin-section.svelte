<script lang="ts">
	import KeyRoundIcon from "@lucide/svelte/icons/key-round";
	import { tick } from "svelte";
	import { Button } from "#lib/components/ui/button/index.js";
	import * as Field from "#lib/components/ui/field/index.js";
	import { PinInput } from "#lib/components/ui/pin-input/index.js";
	import { Spinner } from "#lib/components/ui/spinner/index.js";
	import { m } from "#lib/i18n/index.js";
	import type { ProfileView } from "#lib/nuvio/profile.js";
	import { clearProfilePin, setProfilePin } from "../profiles.remote.ts";

	let {
		profile,
		active = false,
	}: {
		profile: ProfileView;
		active?: boolean;
	} = $props();

	let currentPin = $state("");
	let newPin = $state("");
	let confirmPin = $state("");

	let currentPinRef = $state<HTMLInputElement | null>(null);
	let newPinRef = $state<HTMLInputElement | null>(null);
	let confirmPinRef = $state<HTMLInputElement | null>(null);

	$effect(() => {
		if (!active) {
			return;
		}
		const target = profile.pin_enabled ? currentPinRef : newPinRef;
		tick().then(() => {
			requestAnimationFrame(() => target?.focus());
		});
	});

	const currentPinIssue = $derived(
		setProfilePin.fields.currentPin.issues()?.[0]?.message ??
			clearProfilePin.fields.currentPin.issues()?.[0]?.message,
	);
	const newPinIssue = $derived(
		setProfilePin.fields.newPin.issues()?.[0]?.message,
	);
	const confirmPinIssue = $derived(
		setProfilePin.fields.confirmPin.issues()?.[0]?.message,
	);
	const fallbackIssue = $derived.by(() => {
		const all = [
			...(setProfilePin.fields.allIssues() ?? []),
			...(clearProfilePin.fields.allIssues() ?? []),
		];
		const visible = new Set([
			...(profile.pin_enabled ? ["currentPin"] : []),
			"newPin",
			"confirmPin",
		]);
		return all.find((issue) => !visible.has(issue.path.join(".")))?.message;
	});
	const busy = $derived(
		setProfilePin.pending > 0 || clearProfilePin.pending > 0,
	);
</script>

<div>
	<div class="mb-3 flex flex-col gap-0.5">
		<p class="flex items-center gap-1.5 text-sm font-medium text-foreground">
			<KeyRoundIcon class="size-4" />
			{m.profiles_pin_manage_heading()}
		</p>
		<p class="text-xs text-muted-foreground">
			{profile.pin_enabled
				? m.profiles_pin_manage_hint_active()
				: m.profiles_pin_manage_hint_set()}
		</p>
	</div>

	<form
		id="set-profile-pin-form"
		{...setProfilePin}
		novalidate
		class="flex flex-col"
	>
		<input
			{...setProfilePin.fields.profileId.as("hidden", String(profile.profile_index))}
		/>

		{#if profile.pin_enabled}
			<div class="mb-7">
				<Field.Field data-invalid={currentPinIssue ? true : undefined}>
					<Field.FieldLabel for="manage-current-pin">
						{m.profiles_pin_current_label()}
					</Field.FieldLabel>
					<PinInput
						id="manage-current-pin"
						size="sm"
						bind:ref={currentPinRef}
						onComplete={() => newPinRef?.focus()}
						{...setProfilePin.fields.currentPin.as("password")}
						bind:value={currentPin}
					/>
					{#if currentPinIssue}
						<Field.FieldError>{currentPinIssue}</Field.FieldError>
					{/if}
				</Field.Field>
			</div>
		{/if}

		<div class="flex flex-col gap-3">
			<Field.Field data-invalid={newPinIssue ? true : undefined}>
				<Field.FieldLabel for="manage-new-pin">
					{m.profiles_pin_new_label()}
				</Field.FieldLabel>
				<PinInput
					id="manage-new-pin"
					size="sm"
					bind:ref={newPinRef}
					onComplete={() => confirmPinRef?.focus()}
					onBackspaceEmpty={() => {
						if (profile.pin_enabled) {
							currentPinRef?.focus();
						}
					}}
					{...setProfilePin.fields.newPin.as("password")}
					bind:value={newPin}
				/>
				{#if newPinIssue}
					<Field.FieldError>{newPinIssue}</Field.FieldError>
				{/if}
			</Field.Field>

			<Field.Field data-invalid={confirmPinIssue ? true : undefined}>
				<Field.FieldLabel for="manage-confirm-pin">
					{m.profiles_pin_confirm_label()}
				</Field.FieldLabel>
				<PinInput
					id="manage-confirm-pin"
					size="sm"
					bind:ref={confirmPinRef}
					onBackspaceEmpty={() => newPinRef?.focus()}
					{...setProfilePin.fields.confirmPin.as("password")}
					bind:value={confirmPin}
				/>
				{#if confirmPinIssue}
					<Field.FieldError>{confirmPinIssue}</Field.FieldError>
				{/if}
			</Field.Field>
		</div>

		{#if fallbackIssue}
			<p class="mt-3 text-sm text-destructive" role="alert">{fallbackIssue}</p>
		{/if}

		<div class="mt-4 flex flex-wrap items-center justify-between gap-2">
			{#if profile.pin_enabled}
				<Button
					type="submit"
					form="clear-profile-pin-form"
					variant="outline"
					size="sm"
					class="text-destructive hover:text-destructive"
					disabled={busy}
				>
					{#if clearProfilePin.pending > 0}
						<Spinner data-icon="inline-start" />
					{/if}
					{m.profiles_pin_clear_button()}
				</Button>
			{:else}
				<div></div>
			{/if}

			<Button type="submit" variant="secondary" size="sm" disabled={busy}>
				{#if setProfilePin.pending > 0}
					<Spinner data-icon="inline-start" />
				{/if}
				{profile.pin_enabled
					? m.profiles_pin_change_button()
					: m.profiles_pin_set_button()}
			</Button>
		</div>
	</form>

	{#if profile.pin_enabled}
		<form id="clear-profile-pin-form" {...clearProfilePin} novalidate>
			<input
				{...clearProfilePin.fields.profileId.as("hidden", String(profile.profile_index))}
			/>
			<input {...clearProfilePin.fields.currentPin.as("hidden", currentPin)} />
		</form>
	{/if}
</div>
