import { describe, expect, it } from "vitest";
import { parseQuickAdd } from "../src/lib/quickAdd";

// Saturday 26 December 2026, 10:00
const TODAY = "2026-12-26";
const run = (text: string, mode = "Auto", now = 600, today = TODAY) => parseQuickAdd(text, mode, today, now);
/** "title|date|time", or the kind when it is not an event. */
const event = (text: string, now = 600, today = TODAY, mode = "Auto") => {
  const r = run(text, mode, now, today);
  return r.kind === "event" ? `${r.title}|${r.date}|${r.time ?? ""}` : r.kind;
};
/** "amount label", or the kind when it is not an expense. */
const spend = (text: string, mode = "Expense") => {
  const r = run(text, mode);
  return r.kind === "expense" ? `${r.amount} ${r.label}` : r.kind;
};

describe("times written with a dot", () => {
  it.each([
    ["Train at 5.10pm", "Train|2026-12-26|17:10"],
    ["Meeting 4.05pm", "Meeting|2026-12-26|16:05"],
    ["Call mum at 6.30pm", "Call mum|2026-12-26|18:30"],
    ["Call mum at 6.30 p.m.", "Call mum|2026-12-26|18:30"],
    ["Call mum at 6.30", "Call mum|2026-12-26|18:30"],
    ["Gym tomorrow,6pm", "Gym|2026-12-27|18:00"],
  ])("%s", (text, expected) => {
    expect(event(text)).toBe(expected);
  });
  it("reads every minute of the hour", () => {
    for (let m = 0; m < 60; m++) {
      const mm = String(m).padStart(2, "0");
      expect(event(`Train at 5.${mm}pm`)).toBe(`Train|2026-12-26|17:${mm}`);
    }
  });
  it("does not end up as the amount spent", () => {
    expect(spend("chai 20 at 5.30pm")).toBe("20 chai");
    expect(spend("Dinner 450 6.30pm")).toBe("450 Dinner");
    expect(spend("Coffee at 4.50")).toBe("4.5 Coffee");
  });
  it("allows a full stop or comma after the hour", () => {
    expect(event("Call mum tomorrow at 6.")).toBe("Call mum|2026-12-27|18:00");
    expect(event("Call mum tomorrow at 6,")).toBe("Call mum|2026-12-27|18:00");
    expect(event("Call mum at 6, then shop")).toBe("Call mum, then shop|2026-12-26|18:00");
    expect(run("Call Dr.")).toEqual({ kind: "task", title: "Call Dr." });
  });
});

describe("an hour without am or pm", () => {
  const NYE = "2026-12-31";
  it("puts dinner in the evening and breakfast in the morning", () => {
    expect(event("Dinner with Ana tomorrow at 8")).toBe("Dinner with Ana|2026-12-27|20:00");
    expect(event("Dinner at 8", 7 * 60)).toBe("Dinner|2026-12-26|20:00");
    expect(event("Breakfast tomorrow at 7")).toBe("Breakfast|2026-12-27|07:00");
    expect(event("Wake up at 6")).toBe("Wake up|2026-12-27|06:00");
  });
  it("keeps noon, late morning and shopping where they were", () => {
    expect(event("Breakfast at 12")).toBe("Breakfast|2026-12-26|12:00");
    expect(event("Buy dinner ingredients tomorrow at 11")).toBe("Buy dinner ingredients|2026-12-27|11:00");
    expect(event("Buy breakfast cereal tomorrow at 6")).toBe("Buy breakfast cereal|2026-12-27|18:00");
    expect(event("Breakfast for dinner tonight at 7")).toBe("Breakfast for dinner|2026-12-26|19:00");
  });
  it("puts the small hours of a night on the next day", () => {
    expect(event("Party tonight at 12", 600, NYE)).toBe("Party|2027-01-01|00:00");
    expect(event("Party tonight at 12", 22 * 60, NYE)).toBe("Party|2027-01-01|00:00");
    expect(event("Flight tonight at 1:30", 600, NYE)).toBe("Flight|2027-01-01|01:30");
    expect(event("Flight tonight at 1.30am", 600, NYE)).toBe("Flight|2027-01-01|01:30");
    expect(event("Party tomorrow night at 12")).toBe("Party|2026-12-28|00:00");
    // Already past midnight: the same night
    expect(event("Flight tonight at 1:30", 30, NYE)).toBe("Flight|2026-12-31|01:30");
    // An "am" with its own day is already exact
    expect(event("Night bus tomorrow 4am")).toBe("Night bus|2026-12-27|04:00");
  });
  it("takes the next 9 o'clock", () => {
    expect(event("Standup at 9", 22 * 60 + 30)).toBe("Standup|2026-12-27|09:00");
    expect(event("Standup at 9", 20 * 60)).toBe("Standup|2026-12-26|21:00");
  });
});

describe("dates that were only half understood", () => {
  it.each([
    ["Renew passport 12 Mar 2028", { kind: "task", title: "Renew passport", date: "2028-03-12" }],
    ["Renew passport Mar 12, 2028", { kind: "task", title: "Renew passport", date: "2028-03-12" }],
    ["Party 26 Dec 2027", { kind: "task", title: "Party", date: "2027-12-26" }],
    ["Submit report in 3 days", { kind: "task", title: "Submit report", date: "2026-12-29" }],
    ["Submit report in two weeks", { kind: "task", title: "Submit report", date: "2027-01-09" }],
    ["Submit report in a week's time", { kind: "task", title: "Submit report", date: "2027-01-02" }],
  ])("%s", (text, expected) => {
    expect(run(text)).toEqual(expected);
  });
  it.each([
    ["Call mum day after tomorrow at 6", "Call mum|2026-12-28|18:00"],
    ["Call mum the day after tomorrow at 6", "Call mum|2026-12-28|18:00"],
    ["Submit report in 3 days at 5pm", "Submit report|2026-12-29|17:00"],
    ["Dentist Mon 5pm", "Dentist|2026-12-28|17:00"],
    ["Dentist Thurs at 5", "Dentist|2026-12-31|17:00"],
    ["Dentist Wed 5pm", "Dentist|2026-12-30|17:00"],
    ["Brunch Sun 11:30", "Brunch|2026-12-27|11:30"],
    // Several days cannot be set up, so they stay in the title
    ["Gym Mon-Fri at 7", "Gym Mon-Fri|2026-12-28|19:00"],
    ["Meeting Mon or Tue 5pm", "Meeting Mon or Tue|2026-12-28|17:00"],
    ["Gym every Mon at 7", "Gym every Mon|2026-12-28|19:00"],
  ])("%s", (text, expected) => {
    expect(event(text)).toBe(expected);
  });
  it("leaves ordinary words and round amounts alone", () => {
    for (const text of ["Sit in the sun", "The cat sat down", "Plan to wed", "Check in 3 bags"]) {
      expect(run(text)).toEqual({ kind: "task", title: text });
    }
    expect(spend("Dinner 26 Dec 1200")).toBe("1200 Dinner");
    expect(spend("Dinner 26 Dec 2000")).toBe("2000 Dinner");
    expect(spend("Netflix 649 26 Dec 2026")).toBe("649 Netflix");
  });
});

describe("time ranges", () => {
  /** "title|date|time|minutes" */
  const span = (text: string, mode = "Auto", now = 600) => {
    const r = run(text, mode, now);
    return r.kind === "event" ? `${r.title}|${r.date}|${r.time ?? ""}|${r.durationMin ?? ""}` : r;
  };
  it.each([
    ["Meeting 10-11 tomorrow", "Meeting|2026-12-27|10:00|60"],
    ["Lunch 12-1 tomorrow", "Lunch|2026-12-27|12:00|60"],
    ["Gym 6-7pm", "Gym|2026-12-26|18:00|60"],
    ["Gym 6 to 7.30pm", "Gym|2026-12-26|18:00|90"],
    ["Gym from 6 to 7 tomorrow", "Gym|2026-12-27|18:00|60"],
    ["Lunch 11-1pm", "Lunch|2026-12-26|11:00|120"],
    ["Class 10:00-11:30 tomorrow", "Class|2026-12-27|10:00|90"],
    ["Class 14:00–15:30 tomorrow", "Class|2026-12-27|14:00|90"],
    ["Exam 10am -1pm", "Exam|2026-12-26|10:00|180"],
    ["Party tonight 11pm-1am", "Party|2026-12-26|23:00|120"],
    ["Party 9-1 tonight", "Party|2026-12-26|21:00|240"],
    ["Work 9-5 today", "Work|2026-12-26|09:00|480"],
    ["Party 26 Dec 6-9", "Party|2026-12-26|18:00|180"],
    ["Exam Mon 10-1", "Exam|2026-12-28|10:00|180"],
    ["Exam Wed 10-1", "Exam|2026-12-30|10:00|180"],
    ["Gym between 6-7pm", "Gym|2026-12-26|18:00|60"],
    ["Tomorrow 10-11 standup", "standup|2026-12-27|10:00|60"],
  ])("%s", (text, expected) => {
    expect(span(text)).toBe(expected);
  });
  it("reads a bare pair as hours when Event is picked", () => {
    expect(span("Meeting 11-12", "Event")).toBe("Meeting|2026-12-26|11:00|60");
    expect(span("Meeting 10-11 tomorrow", "Event")).toBe("Meeting|2026-12-27|10:00|60");
  });
  it("keeps the hours in a task's name, on the right day", () => {
    expect(run("Meeting 10-11 tomorrow", "Task")).toEqual({ kind: "task", title: "Meeting 10-11", date: "2026-12-27" });
  });
  it.each([
    ["Diwali 8-11", { kind: "task", title: "Diwali", date: "2027-11-08" }],
    ["Dentist 5-10", { kind: "task", title: "Dentist", date: "2027-10-05" }],
    ["Dentist on 10-11 at 5pm", { kind: "event", title: "Dentist", date: "2027-11-10", time: "17:00" }],
    ["Party Thursday 31-12", { kind: "task", title: "Party Thursday", date: "2026-12-31" }],
  ])("%s is still a date", (text, expected) => {
    expect(run(text)).toEqual(expected);
  });
  it.each(["Read chapters 3-4", "Read pages 10-12", "Buy 10-12 eggs", "Offer 10-15% off", "India won 3-2"])(
    "%s tomorrow is a count, not a time",
    (text) => {
      expect(run(`${text} tomorrow`)).toEqual({ kind: "task", title: text, date: "2026-12-27" });
    },
  );
  it("is not looked for when the line has its own time, or would last all day", () => {
    expect(event("Flight AI 10-11 tomorrow 5pm")).toBe("Flight AI 10-11|2026-12-27|17:00");
    expect(run("Read John 3:16-18")).not.toHaveProperty("durationMin");
    expect(span("Shift 08:00-20:00 tomorrow")).toBe("Shift|2026-12-27|08:00|720");
  });
  it("stays quick on a line full of pairs", () => {
    const start = performance.now();
    for (const mode of ["Auto", "Event", "Task", "Expense"]) run("10-11 ".repeat(800), mode);
    run(`${"10-11 eggs ".repeat(400)}tomorrow`);
    expect(performance.now() - start).toBeLessThan(2000);
  });
  it("does not take a range of dates for hours", () => {
    expect(run("Trip 10-12 Jan", "Event")).toMatchObject({ date: "2027-01-12" });
    expect(run("Trip Jan 10-12", "Event")).toMatchObject({ date: "2027-01-10" });
  });
  it("still refuses a minus amount, and ignores a range when looking for the price", () => {
    expect(run("Coffee 6pm -50").kind).toBe("needs-input");
    expect(spend("Parking 50 6-7pm")).toBe("50 Parking");
  });
});

describe("lakh, crore and thousand", () => {
  it.each([
    ["Rent ₹1.5 lakh", "150000 Rent"],
    ["Rent ₹1.15 lakhs", "115000 Rent"],
    ["Laptop ₹2L", "200000 Laptop"],
    ["₹1.2 cr flat", "12000000 flat"],
    ["Flat ₹1.275 crore", "12750000 Flat"],
    ["Rent ₹12 thousand", "12000 Rent"],
    ["Rent ₹12k", "12000 Rent"],
    ["Fees 1 lakh rupees", "100000 Fees"],
    ["Lunch ₹250/-", "250 Lunch"],
    ["Lunch 250/-", "250 Lunch"],
    ["Lunch Rs. 1,250/- with Ana", "1250 Lunch with Ana"],
  ])("%s", (text, expected) => {
    expect(spend(text, "Auto")).toBe(expected);
    expect(spend(text)).toBe(expected);
  });
  it("needs no mark in Expense mode, where 2L is litres", () => {
    expect(spend("Rent 1.5 lakh")).toBe("150000 Rent");
    expect(spend("Rent 12 thousand")).toBe("12000 Rent");
    expect(spend("milk 120 2L")).toBe("120 milk 2L");
  });
  it("does not take the first letter of a word for lakh", () => {
    expect(spend("₹50 L'Oreal shampoo")).toBe("50 L'Oreal shampoo");
    expect(spend("₹500 crisps")).toBe("500 crisps");
  });
});

describe("the number after \"for\"", () => {
  it.each([
    ["Movie 300 for 2", "300 Movie for 2"],
    ["Dinner 1200 for 4", "1200 Dinner for 4"],
    ["Eggs 90 for 12", "90 Eggs for 12"],
    ["chai 20 at 5.30", "20 chai"],
  ])("%s: how many, or when", (text, expected) => {
    expect(spend(text)).toBe(expected);
  });
  it.each([
    ["2 dosa for 90", "90 2 dosa"],
    ["3 shirts for 1500", "1500 3 shirts"],
    ["2 movie tickets for 500", "500 2 movie tickets"],
    ["petrol for 500", "500 petrol"],
    ["2 pens at 5.50", "5.5 2 pens"],
  ])("%s: the price", (text, expected) => {
    expect(spend(text)).toBe(expected);
  });
});

describe("money sentences", () => {
  it.each([
    ["spent 300 on groceries", "300 groceries"],
    ["I paid 500 for petrol", "500 petrol"],
    ["Paid rent 9000", "9000 rent"],
    ["paid 500 electricity bill", "500 electricity bill"],
  ])("%s is logged without a rupee sign", (text, expected) => {
    expect(spend(text, "Auto")).toBe(expected);
  });
  it.each(["Paid 2 bills", "Spent 3 nights in Goa", "Spent 2 hours on the report", "Paid the bill", "Paid leave from 28 to 30 Dec"])(
    "%s has no amount",
    (text) => {
      expect(run(text).kind).toBe("task");
    },
  );
  it.each([
    "Received ₹500 from Sam",
    "Got ₹500 from Sam",
    "Salary ₹50,000",
    "December salary ₹50,000",
    "Got my salary ₹50,000",
    "Income ₹900",
    "₹50,000 salary credited",
    "Earned ₹900 tutoring",
    "Sam paid me ₹500",
  ])("%s is not spending", (text) => {
    for (const mode of ["Auto", "Expense"]) {
      expect(run(text, mode)).toEqual({ kind: "needs-input", message: expect.stringMatching(/received/) });
    }
  });
  it.each([
    ["Paid maid salary ₹3000", "3000 maid salary"],
    ["Maid salary ₹3000", "3000 Maid salary"],
    ["Salary ₹3000 to maid", "3000 Salary to maid"],
    ["Income tax ₹5000", "5000 Income tax"],
    ["Got shoes ₹900 from Bata", "900 Got shoes from Bata"],
  ])("%s is spending", (text, expected) => {
    expect(spend(text, "Auto")).toBe(expected);
    expect(spend(text)).toBe(expected);
  });
  it.each(["Uber ₹250 yesterday", "Cab ₹250 last night", "Uber ₹250 2 days ago", "spent 300 on lunch yesterday"])(
    "%s is not logged as today's",
    (text) => {
      expect(run(text)).toEqual({ kind: "needs-input", message: expect.stringMatching(/only be logged for today/) });
    },
  );
});

describe("moods with \"not\"", () => {
  const LOW = { kind: "mood", mood: 1 };
  const OKAY = { kind: "mood", mood: 2 };
  it.each([
    "not feeling great", "not happy", "not feeling good", "not very happy", "not fine", "not really good",
    "not that great", "not great", "not so good", "not feeling well", "don't feel great", "I don’t feel so good",
  ])("%s is low", (text) => {
    expect(run(text, "Mood")).toEqual(LOW);
  });
  it.each(["not bad", "not too bad", "not feeling that bad", "not feeling low"])("%s is okay", (text) => {
    expect(run(text, "Mood")).toEqual(OKAY);
  });
  it("is a mood in Auto too", () => {
    expect(run("Feeling not bad")).toEqual(OKAY);
    for (const text of ["Not feeling great", "I'm not feeling great", "I’m not feeling great", "I don't feel good"]) {
      expect(run(text), text).toEqual(LOW);
    }
    expect(run("I’m feeling great")).toEqual({ kind: "mood", mood: 4 });
    expect(run("Do not disturb Sam")).toEqual({ kind: "task", title: "Do not disturb Sam" });
  });
  it("keeps a plan that only starts with a feeling", () => {
    expect(run("Not feeling like cooking")).toEqual({ kind: "task", title: "Not feeling like cooking" });
    expect(run("Not feeling well, call doctor tomorrow at 5").kind).toBe("event");
  });
  it("leaves the other moods as they were", () => {
    const moods = ["rough", "low", "okay", "good", "great"].map((text) => run(text, "Mood"));
    expect(moods).toEqual([0, 1, 2, 3, 4].map((mood) => ({ kind: "mood", mood })));
  });
});
