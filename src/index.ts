import "dotenv/config";
import mic from 'mic';
import { Writer } from 'wav';
import { Writable } from 'stream';
import Groq from "groq-sdk";
import fs, { createWriteStream } from 'fs';

const groq = new Groq();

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
    // console.log("Starting listening process...");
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
    }, 3000)
    state.mic.start();
};


const silence = async () => {
    // console.log("Detected silence...");
    if (!state.recording) return;
    state.recording = false;
    state.mic.stop();
    const audioFilename = await save(state.chunks);
    console.log(await transcribe(audioFilename));
    record();
};

const save = async (chunks: Buffer[]): Promise<string> => {
    return new Promise((resolve, reject) => {
        // console.log("Saving audio...");
        const audioBuffer = Buffer.concat(chunks);
        const wavWriter = new Writer({ sampleRate: 16000, channels: 1 });
        const filename = `${Date.now()}.wav`;
        const filePath = './audio/' + filename;
        wavWriter.pipe(createWriteStream(filePath));
        wavWriter.on('finish', () => {
            resolve(filePath);
        });
        wavWriter.on('error', err => {
            reject(err);
        });
        wavWriter.end(audioBuffer);
    });
};

const transcribe = async (filename: string) => {
  const transcription = await groq.audio.transcriptions.create({
    file: fs.createReadStream(filename),
    model: "whisper-large-v3-turbo",
    // prompt: "Specify context or spelling", // Optional
    response_format: "verbose_json", // Optional
    timestamp_granularities: ["word", "segment"], // Optional (must set response_format to "json" to use and can specify "word", "segment" (default), or both)
    language: "es", // Optional
    temperature: 0.0, // Optional
  });
  // To print only the transcription text, you'd use console.log(transcription.text); (here we're printing the entire transcription object to access timestamps)
  // console.log(JSON.stringify(transcription, null, 2));
  return transcription.text
}
record()