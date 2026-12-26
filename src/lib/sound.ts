/**
 * The rest timer's beep. iOS only plays sound from audio that was started by a tap, so the context
 * is made when a set is ticked off and kept for the beep that comes later.
 */
let audio: AudioContext | undefined;

export function primeSound() {
	audio ??= new AudioContext();
	void audio.resume();
	return audio;
}

export function beep() {
	const audio = primeSound();
	const tone = audio.createOscillator();
	tone.frequency.value = 880;
	tone.connect(audio.destination);
	tone.start();
	tone.stop(audio.currentTime + 0.25);
}
