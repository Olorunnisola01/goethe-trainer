/** One question. `a` is the right answer: the index of an option, person or ad (-1: no ad fits), or right / wrong */
export interface Item {
  q?: string;
  who?: string;          // comments: the person and what they wrote
  text?: string;
  o?: string[];
  a: number | boolean;
  e: string;             // why, in English
  ev?: string;           // the words of the text that prove it
}

export interface ReadText { title: string; source: string; paras: string[]; items: Item[] }
interface PartInfo { min: number; task: string; instr: string; lead?: string }
export type ReadPart = PartInfo & (
  | { kind: 'tf' | 'mc'; texts: ReadText[] }
  | { kind: 'ads'; ads: { title: string; text: string }[]; items: Item[] }
  | { kind: 'yn'; items: Item[] }
);

export interface Line { v: 'f' | 'm'; who?: string; t: string }
export interface Recording { id: string; what?: string; lines: Line[] }
export interface HearPart {
  plays: number;         // how often a recording is heard
  prep: number;          // seconds to read the questions first
  task: string;
  instr: string;
  people?: string[];     // who says what?
  recs: (Recording & { items: Item[] })[];
}

export interface WriteTask {
  kind: 'informal' | 'opinion' | 'formal';
  min: number;
  words: number;
  points: number;
  task: string;
  situation: string;
  quote?: { who: string; text: string };
  list?: string[];
  instr: string;
  model: string;
  phrases: [string, string][];
}

/** The partner or examiner says something, the learner answers */
export interface Turn { id: string; t: string; cue: string; model: string; who?: string; v?: 'f' | 'm' }

export interface Speaking {
  prep: number;
  plan: { min: number; task: string; situation: string; instr: string; list: string[]; turns: Turn[] };
  talk: { min: number; task: string; instr: string; slides: [string, string][]; topics: { title: string; model: string[]; ask: Turn[] }[] };
  react: { min: number; task: string; instr: string; title: string; rec: Recording; cue: string; model: string };
}

export interface Exam {
  id: string;
  level: string;
  reading: { min: number; parts: ReadPart[] };
  listening: { min: number; parts: HearPart[] };
  writing: { min: number; tasks: WriteTask[] };
  speaking: Speaking;
}
