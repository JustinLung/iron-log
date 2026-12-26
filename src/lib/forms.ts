import type { z } from 'zod';

/** First message per field, keyed by dotted path. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
	const errors: Record<string, string> = {};
	for (const issue of error.issues) errors[issue.path.join('.')] ??= issue.message;
	return errors;
}

/** Handles a submit: reads the form, lets the caller convert fields, then validates. */
export function parseForm<T>(
	event: SubmitEvent,
	schema: z.ZodType<T>,
	toInput: (data: Record<string, FormDataEntryValue>) => unknown = (data) => data
): { data?: T; errors: Record<string, string> } {
	event.preventDefault();
	const form = new FormData(event.currentTarget as HTMLFormElement);
	const result = schema.safeParse(toInput(Object.fromEntries(form)));
	return result.success ? { data: result.data, errors: {} } : { errors: fieldErrors(result.error) };
}

let errorIds = 0;

/**
 * Form attachment: ties each control to the `.text-error` in its label and focuses the first
 * invalid one. The message is hidden from the label so it is read once, as the description.
 */
export const linkErrors = (errors: Record<string, string>) => (form: HTMLFormElement) => {
	const failed = Object.keys(errors).length > 0;
	let first: Element | undefined;
	for (const control of form.querySelectorAll('input, select, textarea')) {
		const message = control.closest('label')?.querySelector('.text-error');
		if (!message) continue;
		message.id ||= `form-error-${++errorIds}`;
		message.setAttribute('aria-hidden', 'true');
		const invalid = failed && !!message.textContent?.trim();
		control.setAttribute('aria-invalid', String(invalid));
		if (invalid) control.setAttribute('aria-describedby', message.id);
		else control.removeAttribute('aria-describedby');
		if (invalid) first ??= control;
	}
	(first as HTMLElement | undefined)?.focus();
};
