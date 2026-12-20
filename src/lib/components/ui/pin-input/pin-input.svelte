<script lang="ts">
	import EyeIcon from "@lucide/svelte/icons/eye";
	import EyeOffIcon from "@lucide/svelte/icons/eye-off";
	import {
		PinInput as PinInputPrimitive,
		type PinInputRootProps,
		REGEXP_ONLY_DIGITS,
	} from "bits-ui";
	import { Button } from "#lib/components/ui/button/index.js";
	import { m } from "#lib/i18n/index.js";
	import { cn } from "#lib/utils.js";
	import { extractPinDigits, PIN_LENGTH } from "./pin-otp-helpers.js";

	type Props = Omit<
		PinInputRootProps,
		| "children"
		| "inputId"
		| "inputRef"
		| "maxlength"
		| "pattern"
		| "ref"
		| "size"
		| "type"
		| "value"
	> & {
		id?: string;
		ref?: HTMLInputElement | null;
		value?: string;
		revealed?: boolean;
		showToggle?: boolean;
		size?: "default" | "sm";
		onComplete?: (value: string) => void;
		onBackspaceEmpty?: () => void;
		class?: string;
		"data-slot"?: string;
		// Accept HTML input `type` when spreading form field props (ignored internally).
		type?: string;
	};

	let {
		id,
		ref = $bindable<HTMLInputElement | null>(null),
		value = $bindable(""),
		revealed = $bindable(false),
		showToggle = true,
		size = "default",
		onComplete,
		onBackspaceEmpty,
		type: _ignoredType,
		class: className,
		disabled = false,
		autofocus = false,
		"aria-invalid": ariaInvalid,
		"data-slot": dataSlot = "pin-input",
		...restProps
	}: Props = $props();

	let rootEl = $state<HTMLElement | null>(null);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	class={cn("inline-flex items-center gap-2", className)}
	onkeydown={(event) => {
		if (
			event.target === ref &&
			!event.defaultPrevented &&
			event.key === "Backspace" &&
			value.length === 0 &&
			onBackspaceEmpty
		) {
			event.preventDefault();
			onBackspaceEmpty();
		}
	}}
>
	<PinInputPrimitive.Root
		bind:ref={rootEl}
		bind:inputRef={ref}
		bind:value
		id={id ? `${id}-root` : undefined}
		inputId={id}
		maxlength={PIN_LENGTH}
		pattern={REGEXP_ONLY_DIGITS}
		inputmode="numeric"
		autocomplete="one-time-code"
		pushPasswordManagerStrategy="none"
		pasteTransformer={extractPinDigits}
		{disabled}
		{autofocus}
		{onComplete}
		aria-invalid={ariaInvalid}
		data-slot={dataSlot}
		class={cn(
			"inline-flex items-center gap-1.5",
			disabled && "opacity-50",
		)}
		{...restProps}
		type={revealed ? "text" : "password"}
	>
		{#snippet children({ cells, isFocused })}
			{#each cells as cell, idx (idx)}
				<PinInputPrimitive.Cell
					{cell}
					class={cn(
						"flex items-center justify-center rounded-md border border-input bg-transparent text-base font-medium shadow-xs select-none transition-[border-color,box-shadow] dark:bg-input/30",
						size === "sm" ? "h-10 w-10" : "h-11 w-11",
						isFocused &&
							cell.isActive &&
							"border-ring ring-2 ring-ring/50",
						ariaInvalid && "border-destructive dark:border-destructive/70",
						ariaInvalid &&
							isFocused &&
							cell.isActive &&
							"ring-destructive/20 dark:ring-destructive/40",
						disabled && "cursor-not-allowed",
					)}
				>
					{#if cell.char !== null && cell.char !== undefined}
						<span aria-hidden="true">{revealed ? cell.char : "•"}</span>
					{:else if cell.hasFakeCaret}
						<span
							aria-hidden="true"
							class="pointer-events-none h-4 w-px animate-pulse bg-foreground"
						></span>
					{/if}
				</PinInputPrimitive.Cell>
			{/each}
		{/snippet}
	</PinInputPrimitive.Root>

	{#if showToggle}
		<Button
			type="button"
			variant="ghost"
			size="icon-sm"
			tabindex={-1}
			class="h-10 w-9 shrink-0 text-muted-foreground hover:text-foreground"
			onclick={() => (revealed = !revealed)}
			{disabled}
			aria-pressed={revealed}
			aria-label={revealed ? m.profiles_pin_hide() : m.profiles_pin_show()}
		>
			{#if revealed}
				<EyeOffIcon class="size-4" />
			{:else}
				<EyeIcon class="size-4" />
			{/if}
		</Button>
	{/if}
</div>
