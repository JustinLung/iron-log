/**
 * The server's answer, or the kept copy when there is none or it takes longer than `ms`. With
 * nothing kept, a slow answer is still waited for.
 */
export async function answerOrKept<T>(
	answer: Promise<T>,
	kept: () => Promise<T | undefined>,
	ms: number
): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const slow = new Promise<'slow'>((resolve) => (timer = setTimeout(resolve, ms, 'slow')));
	try {
		const first = await Promise.race([answer, slow]);
		if (first !== 'slow') return first;
		return (await kept()) ?? (await answer);
	} catch (error) {
		const copy = await kept();
		if (copy !== undefined) return copy;
		throw error;
	} finally {
		clearTimeout(timer);
	}
}
