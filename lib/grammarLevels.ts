/* A section of the grammar book for another level than its chapter says so at the end
   of its title: "15.4 As If: als ob, als wenn · B1", "13.5 Relative Clauses · A2/B1".
   The pages show the mark as a badge, or leave it out. */

export type Level = 'A1' | 'A2' | 'B1' | 'B2';

const MARK = / · ((?:A1|A2|B1|B2)(?:\/(?:A1|A2|B1|B2))*)$/;

export const withoutLevels = (title: string) => title.replace(MARK, '');
export const markedLevels = (title: string) => (MARK.exec(title)?.[1].split('/') ?? []) as Level[];
