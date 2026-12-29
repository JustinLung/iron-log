/** Re-encodes a video to 720p in the browser, to get under an upload limit. */
import { shrunkBitrate } from '#lib/domain/video/video.ts';

export const canShrink = () => typeof VideoEncoder !== 'undefined';

/** Throws when this browser cannot read or write the file's codecs, or when `signal` aborts. */
export async function shrink(
	file: File,
	onprogress: (fraction: number) => void,
	signal: AbortSignal
): Promise<File> {
	// Loaded on demand: only an oversized video needs it.
	const {
		ALL_FORMATS,
		BlobSource,
		BufferTarget,
		Conversion,
		Input,
		Mp4OutputFormat,
		Output,
		Quality
	} = await import('mediabunny');
	const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
	const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
	const bitrate = shrunkBitrate(await input.computeDuration());
	const conversion = await Conversion.init({
		input,
		output,
		video: async (track) => {
			const [width, height] = [await track.getDisplayWidth(), await track.getDisplayHeight()];
			// The shorter side comes down to 720, and nothing is scaled up.
			const size = Math.min(720, width, height);
			return {
				...(width < height ? { width: size } : { height: size }),
				codec: 'avc',
				quality: new Quality({ bitrate }),
				forceTranscode: true
			};
		}
	});
	// Going ahead without a track would lose the picture or the sound without saying so.
	if (!conversion.isValid || conversion.discardedTracks.length) {
		throw new Error('This browser cannot convert the video');
	}
	conversion.onProgress = onprogress;
	// It may have been cancelled while the file was being read.
	signal.throwIfAborted();
	const cancel = () => void conversion.cancel();
	signal.addEventListener('abort', cancel);
	try {
		await conversion.execute();
	} finally {
		signal.removeEventListener('abort', cancel);
	}
	const name = file.name.replace(/\.\w+$/, '') + '-720p.mp4';
	return new File([output.target.buffer!], name, { type: 'video/mp4' });
}
