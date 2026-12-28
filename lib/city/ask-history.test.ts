// ask-history: the course so far under each question.
import { expect, test } from "bun:test";
import { historyNotes } from "./ask-history";
import { freshQuestions } from "./ask-ways";

const rows = [
  { role: "user", content: "Was ist das?" },
  {
    role: "assistant",
    content: "Der Zwinger.",
    toolCalls: [
      {
        function: {
          name: "zeige",
          arguments: '{"ziele":[{"name":"Zwinger"}]}',
        },
      },
      {
        function: {
          name: "bediene",
          arguments:
            '{"schritte":[{"ref":"Stadtansicht","action":"setStyle","args":["comic"]}]}',
        },
      },
      {
        function: {
          name: "vorschlaege",
          arguments: '{"fragen":["Wer baute ihn?"]}',
        },
      },
    ],
  },
  { role: "user", content: "Und daneben?" },
];

test("the first question has no note, the next the course before it", () => {
  const [first, second] = historyNotes(rows);
  expect(first).toBeNull();
  expect(second).toContain("Zwinger");
  expect(second).toContain("setStyle comic");
  expect(second).toContain("Wer baute ihn?");
  expect(second).toContain("Was ist das?");
  expect(second).not.toContain("Und daneben?");
});

test("an earlier question's note stays the same as the talk goes on", () => {
  const more = [
    ...rows,
    { role: "assistant", content: "Die Oper." },
    { role: "user", content: "Wann?" },
  ];
  expect(historyNotes(more)[1]).toBe(historyNotes(rows)[1]);
});

test("freshQuestions drops what was asked or offered", () => {
  expect(
    freshQuestions(["Wer baute ihn?", "Wie alt?"], ["wer baute ihn"])
  ).toEqual(["Wie alt?"]);
});
