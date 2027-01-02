import { describe, expect, it } from "vitest";
import { destination, parseNumber, parseQuickAdd, receipt } from "../src/lib/quickAdd";

// Saturday 26 December 2026, 10:00
const TODAY = "2026-12-26";
const run = (text: string, mode = "Auto", now = 600) => parseQuickAdd(text, mode, TODAY, now);
const amount = (text: string, mode = "Expense") => {
  const r = run(text, mode);
  return r.kind === "expense" ? r.amount : r.kind;
};

describe("suggestions in the Quick Add window", () => {
  it.each([
    ["Call mum tomorrow at 6", { kind: "event", title: "Call mum", date: "2026-12-27", time: "18:00" }],
    ["Coffee ₹4.50", { kind: "expense", label: "Coffee", amount: 4.5, category: "Food" }],
    ["Read 20 pages", { kind: "reading", pages: 20 }],
    ["Yoga every Monday at 7", { kind: "event", title: "Yoga every Monday", date: "2026-12-28", time: "19:00" }],
    ["Book flights by Friday", { kind: "task", title: "Book flights", date: "2027-01-01" }],
    ["Feeling great today", { kind: "mood", mood: 4 }],
    ["2 glasses of water", { kind: "water", glasses: 2 }],
    ["Note: ask Kabir about the brief", { kind: "note", text: "ask Kabir about the brief" }],
  ])("%s", (text, expected) => {
    expect(run(text)).toEqual(expected);
  });
});

describe("the picked mode wins", () => {
  it("keeps a priced line as a task in Task mode", () => {
    expect(run("Pay $50 to Sam", "Task")).toEqual({ kind: "task", title: "Pay $50 to Sam" });
    expect(run("Pay ₹50 to Sam", "Task")).toEqual({ kind: "task", title: "Pay ₹50 to Sam" });
  });
  it("only reads water from a water line", () => {
    expect(run("Buy 6 glasses")).toEqual({ kind: "task", title: "Buy 6 glasses" });
    expect(run("6 glasses")).toEqual({ kind: "water", glasses: 6 });
    expect(run("drank 2 glasses")).toEqual({ kind: "water", glasses: 2 });
    expect(run("2 glasses", "Task")).toEqual({ kind: "task", title: "2 glasses" });
  });
  it("covers each mode", () => {
    expect(run("Read 20 pages", "Note")).toEqual({ kind: "note", text: "Read 20 pages" });
    expect(run("Coffee ₹4", "Goal")).toEqual({ kind: "goal", title: "Coffee ₹4" });
    expect(run("Read 20 pages", "Event")).toEqual({ kind: "event", title: "Read 20 pages", date: TODAY });
    expect(run("12", "Reading")).toEqual({ kind: "reading", pages: 12 });
    expect(run("a long one", "Reading").kind).toBe("needs-input");
    expect(run("3", "Health")).toEqual({ kind: "water", glasses: 3 });
    expect(run("water", "Health")).toEqual({ kind: "water", glasses: 1 });
    expect(run("ran a bit", "Health").kind).toBe("needs-input");
    expect(run("not great", "Mood")).toEqual({ kind: "mood", mood: 1 });
    expect(run("purple", "Mood").kind).toBe("needs-input");
    expect(run("Meditate", "Habit")).toEqual({ kind: "habit", name: "Meditate" });
  });
});

describe("amounts", () => {
  it.each([
    ["Rent $1,200", 1200],
    ["Rent ₹1,200", 1200],
    ["Coffee $4.50", 4.5],
    ["₹250 lunch", 250],
    ["lunch Rs 250", 250],
    ["lunch Rs. 250", 250],
    ["lunch 250 rupees", 250],
    ["lunch INR 250", 250],
    ["lunch 250 rs", 250],
    ["Car ₹1,20,000", 120000],
    ["Sofa 1.200,50", 1200.5],
    ["Coffee 4.50", 4.5],
    ["2 coffees 9", 9],
    ["2 coffees ₹9", 9],
    ["Dinner 6pm 450", 450],
    ["Uber 26 Dec 300", 300],
    ["Uber at 6 200", 200],
    ["Laptop 2k", 2000],
    ["42", 42],
  ])("%s → %s", (text, value) => {
    expect(amount(text)).toBe(value);
  });
  it("never guesses", () => {
    for (const text of ["Coffee", "2 coffees", "Rent 26 Dec", "Dinner at 7", "₹0"]) {
      expect(amount(text), text).toBe("needs-input");
    }
  });
  it("normalises numbers", () => {
    expect(["1,200", "1,20,000", "1.200,50", "1,50", "4.50", "1,2,3"].map(parseNumber)).toEqual([
      1200, 120000, 1200.5, 1.5, 4.5, null,
    ]);
  });
  it("picks a category from the words, otherwise Food", () => {
    const category = (text: string) => {
      const r = run(text, "Expense");
      return r.kind === "expense" ? r.category : r.kind;
    };
    expect(["Uber 200", "Rent 9000", "Medicine 80", "Movie 300", "Shoes 999", "Dosa 90"].map(category)).toEqual([
      "Transport", "Home", "Health", "Fun", "Shopping", "Food",
    ]);
  });
  it("cleans the label", () => {
    expect(run("Spent ₹300 on groceries today")).toMatchObject({ label: "groceries", amount: 300 });
    expect(run("₹300")).toMatchObject({ label: "Quick spend" });
  });
  it("treats money for a later day as a task", () => {
    expect(run("Pay ₹500 to Sam tomorrow")).toEqual({ kind: "task", title: "Pay ₹500 to Sam", date: "2026-12-27" });
  });
});

describe("dates, times and durations", () => {
  const event = (text: string, now = 600) => {
    const r = run(text, "Auto", now);
    return r.kind === "event" ? `${r.title}|${r.date}|${r.time ?? ""}` : r.kind;
  };
  it.each([
    ["Dinner today at 8pm", "Dinner|2026-12-26|20:00"],
    ["Dinner tonight at 8", "Dinner|2026-12-26|20:00"],
    ["Gym 6pm", "Gym|2026-12-26|18:00"],
    ["Standup 18:30", "Standup|2026-12-26|18:30"],
    ["Run at 6:15 am tomorrow", "Run|2026-12-27|06:15"],
    ["Run tomorrow morning at 6", "Run|2026-12-27|06:00"],
    ["Read this evening at 7", "Read|2026-12-26|19:00"],
    ["Morning run at 7", "Morning run|2026-12-27|07:00"],
    ["Party 26 Dec at 9pm", "Party|2026-12-26|21:00"],
    ["Party 5 Jan at noon", "Party|2027-01-05|12:00"],
    ["Review Dec 31 at 11", "Review|2026-12-31|11:00"],
    ["Call Sam on Sat at 5", "Call Sam|2027-01-02|17:00"],
  ])("%s", (text, expected) => {
    expect(event(text)).toBe(expected);
  });
  it("reads a bare hour as the next sensible one", () => {
    expect(event("Call at 6")).toBe("Call|2026-12-26|18:00");
    expect(event("Call at 6", 20 * 60)).toBe("Call|2026-12-27|18:00");
    expect(event("Call at 9", 8 * 60)).toBe("Call|2026-12-26|09:00");
    expect(event("Call at 9", 10 * 60)).toBe("Call|2026-12-26|21:00");
  });
  it("gives a date with no time to a task", () => {
    expect(run("File taxes 26 Dec")).toEqual({ kind: "task", title: "File taxes", date: TODAY });
    expect(run("Water plants tonight")).toEqual({ kind: "task", title: "Water plants", date: TODAY });
    expect(run("Pay fees on 31 Feb")).toEqual({ kind: "task", title: "Pay fees on 31 Feb" });
  });
  it("keeps a time in a task's name, since a task has none", () => {
    expect(run("Call Maa tomorrow at 6", "Task")).toEqual({ kind: "task", title: "Call Maa at 6", date: "2026-12-27" });
  });
  it.each([
    ["Deep work for 45m", "45m"],
    ["Deep work 1h", "1h"],
    ["Deep work 90 min", "1h 30m"],
    ["Deep work for 1h 15m", "1h 15m"],
  ])("%s", (text, duration) => {
    expect(run(text)).toEqual({ kind: "task", title: "Deep work", duration });
  });
  it("puts a duration on an event", () => {
    expect(run("Yoga at 6pm for 45m")).toMatchObject({ title: "Yoga", time: "18:00", durationMin: 45 });
  });
});

describe("odd input", () => {
  it("asks instead of guessing", () => {
    for (const text of ["", "   ", "42", "tomorrow at 6", "Note:"]) expect(run(text).kind, text).toBe("needs-input");
  });
  it("keeps emoji and survives very long lines", () => {
    expect(run("🎉 plan party")).toEqual({ kind: "task", title: "🎉 plan party" });
    const long = run("word ".repeat(5000));
    expect(long.kind === "task" && long.title.length).toBeLessThanOrEqual(200);
    expect(run("1".repeat(5000), "Expense").kind).toBe("needs-input");
  });
});

describe("numeric dates, day first", () => {
  it.each([
    ["Party 31/12 9pm", { kind: "event", title: "Party", date: "2026-12-31", time: "21:00" }],
    ["Party 31-12", { kind: "task", title: "Party", date: "2026-12-31" }],
    ["Party 31/12/2027", { kind: "task", title: "Party", date: "2027-12-31" }],
    ["Dentist 5/1", { kind: "task", title: "Dentist", date: "2027-01-05" }],
    ["Dentist on 5-1", { kind: "task", title: "Dentist", date: "2027-01-05" }],
  ])("%s", (text, expected) => {
    expect(run(text)).toEqual(expected);
  });
  it.each(["Party 45/13", "Add 1/2 cup sugar", "Support 24/7", "Read chapters 3-4", "Version 1.2/3"])(
    "%s is not a date",
    (text) => {
      expect(run(text)).toEqual({ kind: "task", title: text });
    },
  );
});

describe("a time that has passed", () => {
  const late = 21 * 60 + 30;
  it("means tomorrow when no day is named", () => {
    expect(run("Gym 6am", "Auto", late)).toMatchObject({ date: "2026-12-27", time: "06:00" });
    expect(run("Gym 06:00", "Event", late)).toMatchObject({ date: "2026-12-27" });
  });
  it("stays today when today is said", () => {
    expect(run("Gym today 6am", "Auto", late)).toMatchObject({ date: TODAY, time: "06:00" });
    expect(run("Gym tonight at 8", "Auto", late)).toMatchObject({ date: TODAY, time: "20:00" });
  });
});

describe("refunds and minus amounts", () => {
  it.each(["₹-50 refund", "-50", "-₹50 lunch", "Coffee -50", "refund ₹200"])("%s is not an expense", (text) => {
    for (const mode of ["Auto", "Expense"]) {
      const r = run(text, mode);
      expect(r.kind, mode).toBe("needs-input");
    }
  });
  it("leaves a dash used as punctuation alone", () => {
    expect(amount("lunch - 50")).toBe(50);
  });
});

describe("expense labels", () => {
  it("drops a time or today from the label", () => {
    expect(run("chai 20 at 5pm", "Expense")).toMatchObject({ label: "chai", amount: 20 });
    expect(run("Netflix ₹649 today")).toMatchObject({ label: "Netflix", amount: 649 });
  });
  it("does not log another day's spend as today's", () => {
    for (const text of ["Netflix 649 on 28 dec", "Netflix ₹649 on 28/12", "Taxi ₹90 tomorrow"]) {
      expect(run(text, "Expense").kind, text).toBe("needs-input");
    }
    expect(run("Netflix ₹649 on 28 dec").kind).toBe("needs-input");
  });
});

describe("what is said about an entry", () => {
  const day = "2027-01-01";
  const read = (line: string) => {
    const r = parseQuickAdd(line, "Auto", day, 12 * 60);
    if (r.kind === "needs-input") throw new Error(r.message);
    return r;
  };

  it("names where it goes", () => {
    expect(destination(read("gym"), day)).toBe("Today · Today's list");
    expect(destination(read("Dinner tomorrow at 8pm"), day)).toBe("Sat 2 Jan 20:00 · Calendar");
    expect(destination(read("Coffee ₹4.50"), day)).toBe("Money · ₹4.50");
  });

  it("confirms with the page to open", () => {
    expect(receipt(read("Dinner tomorrow at 8pm"), day)).toEqual({
      text: "Dinner is on Sat 2 Jan at 20:00.",
      open: "calendar",
    });
    expect(receipt(read("Note: ask Kabir"), day).open).toBe("notes");
  });

  it("does not claim a log that could not happen", () => {
    expect(receipt(read("2 glasses of water"), day, { water: true }).text).toBe("Already at 12 glasses today.");
    expect(receipt(read("Read 20 pages"), day, { reading: true }).text).toMatch(/^Nothing logged/);
  });
});
