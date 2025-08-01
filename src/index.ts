import "dotenv/config";
import mic from 'mic';
import { Writer } from 'wav';
import sound  from 'sound-play'
import { Writable } from 'stream';
import Groq from "groq-sdk";
import fs, { createWriteStream } from 'fs';
import { ChatGroq } from "@langchain/groq";
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";


const chat = new ChatGroq({
  model: "qwen/qwen3-32b",
  temperature: 0,
});

const agent = createReactAgent({
  llm: chat,
  tools: [],
});

const systemPromptTemplate = `Eres una asistente llamada Victoria y vas a ayudar al usuario a
resolver sus problemas. Recuerda responder de manera clara y concisa.
Recuerda responder siempre en Ingles.
La hora actual es {current_time}.
Estamos en {country}`;

const callAgent = async (input: string, state: Record<string, any> = {}) => {
  state.lastPrompt = `System: \n${
    systemPromptTemplate
    .replace("{current_time}", new Date().toLocaleTimeString())
    .replace("{country}", "Argentina")}
    \nUser: \n${input}\n`;

  const response = await agent.invoke({
    messages: [
      new SystemMessage(systemPromptTemplate
        .replace("{current_time}", new Date().toLocaleTimeString())
        .replace("{country}", "Argentina")
      ),
      new HumanMessage(input),
    ]
  });
  const text = response.messages[response.messages.length - 1].content.toString();

  if (text.startsWith('<think>')) {
    const arr = text.split('</think>');
    state.thought = arr[0].replace('<think>', '').trim();
    console.log("Thought:", state.thought);
    return arr[1].trim();
  } else {
    state.thought = undefined;
    return text;
  }
};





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
    console.log("Detected silence...");
    if (!state.recording) return;
    state.recording = false;
    state.mic.stop();
    const audioFilename = await save(state.chunks);
    const userInput = await transcribe(audioFilename)
    console.log("Transcribed text:", userInput);
    // if (userInput.trim().toLowerCase().includes("victoria")) {
    if (userInput.trim() !== "Gracias.") {
        const response = await callAgent(userInput);
        const audioResponse = await talk(response);
        await sound.play(audioResponse);
    }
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

const talk = async (text: string) => {
  const response = await groq.audio.speech.create({
    model: "playai-tts",
    voice: "Celeste-PlayAI",
    input: text,
    response_format: "wav"
  });
  const buffer = Buffer.from(await response.arrayBuffer());
  const filename = `./audio/out-${Date.now()}.wav`;
  await fs.promises.writeFile(filename, buffer);
  return filename;
}




record()