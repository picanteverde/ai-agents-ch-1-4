import mic from 'mic';
import { Writer } from 'wav';
import { Writable } from 'stream';
import fs, { createWriteStream } from 'fs';

const state: {
  recording: boolean;
  chunks: Buffer[];
  mic: ReturnType<typeof mic>;
  stream?: NodeJS.ReadableStream;
} = {
  recording: false,
  chunks: [],
  mic: mic({ rate: '16000', channels: '1', debug: false, exitOnSilence: 6 })
}
state.stream = state.mic.getAudioStream();

const record = () => {
    console.log("Starting listening process...");
    state.mic.stop();
    state.stream?.unpipe();
    state.mic = mic({ rate: '16000', channels: '1', debug: false, exitOnSilence: 10 });
    state.stream = state.mic.getAudioStream();
    state.chunks = [];
    state.recording = true;
    state.stream?.pipe(new Writable({
        write(chunk, _, callback) {
            if (!state.recording) return callback();
            state.chunks.push(chunk);
            callback();
        }
    }));
    setTimeout(() => {
      state.stream?.on('silence', silence);
    }, 500)
    setTimeout(() => {
      silence();
    }, 8000)
    state.mic.start();
};


const silence = async () => {
    console.log("Detected silence...");
    if (!state.recording) return;
    state.recording = false;
    state.mic.stop();
    const audioFilename = await save(state.chunks);
    
    record();
};

const save = async (chunks: Buffer[]) => {
    return new Promise((resolve, reject) => {
        console.log("Saving audio...");
        const audioBuffer = Buffer.concat(chunks);
        const wavWriter = new Writer({ sampleRate: 16000, channels: 1 });
        const filename = `${Date.now()}.wav`;
        const filePath = './audio/' + filename;
        wavWriter.pipe(createWriteStream(filePath));
        wavWriter.on('finish', () => {
            resolve(filename);
        });
        wavWriter.on('error', err => {
            reject(err);
        });
        wavWriter.end(audioBuffer);
    });
};

record()