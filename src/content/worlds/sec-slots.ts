import type { FlowEffect, FlowMod } from "@/game/flow";
import type { Slot } from "@/game/types";

type FlowSlot = Slot<FlowMod, FlowEffect>;

export const secretsSlot: FlowSlot = {
  id: "secrets",
  label: "Secrets",
  tier: "code",
  question: "Where does the database password live?",
  options: [
    {
      id: "code",
      name: "In the code",
      icon: "📄",
      cost: 0,
      blurb: "It sits in config.py in the repo",
      why: "Anyone who gets a copy of the repo gets the password.",
    },
    {
      id: "env",
      name: "In the deploy config",
      icon: "⚙️",
      cost: 0,
      blurb: "Set as an environment variable when servers start, and never changed",
      why: "It's out of the repo, but it never changes, so a copy that leaks once works forever.",
      effect: { gate: ["repo"], stops: "The repo had no password in it." },
    },
    {
      id: "manager",
      name: "Secrets manager",
      icon: "🔐",
      cost: 40,
      blurb: "Servers fetch it at start-up, and it rotates every day",
      correct: true,
      why: "It's never in the code, and a copy that leaks stops working at the next rotation.",
      effect: {
        gate: ["repo", "old-secret"],
        stops: {
          repo: "The repo had no password in it.",
          "old-secret": "That password was rotated months ago, so it no longer works.",
        },
      },
    },
  ],
};

export const queriesSlot: FlowSlot = {
  id: "queries",
  label: "Database queries",
  tier: "code",
  question: "How does the app put user input into SQL?",
  options: [
    {
      id: "concat",
      name: "Glue strings together",
      icon: "🧵",
      cost: 0,
      blurb: "\"SELECT … WHERE name = '\" + input + \"'\"",
      why: "Input becomes part of the SQL, so a quote in the input can rewrite the query.",
    },
    {
      id: "escape",
      name: "Escape quotes by hand",
      icon: "✂️",
      cost: 0,
      blurb: "Strip or double every quote before gluing",
      why: "It stops the classic attack, but encoding tricks slip past hand-written escaping.",
      effect: { gate: ["sqli"], stops: "The escaping stripped the quote, so the classic attack did nothing." },
    },
    {
      id: "params",
      name: "Parameterized queries",
      icon: "🧷",
      cost: 20,
      blurb: "Send the SQL and the input separately; input is always data",
      correct: true,
      why: "The database never reads input as SQL, so no trick in the input can change the query.",
      effect: { gate: ["sqli", "sqli-new"], stops: "The query treated the input as plain data, so the attack did nothing." },
    },
  ],
};

export const networkSlot: FlowSlot = {
  id: "network",
  label: "Network access",
  tier: "identity",
  question: "How do employees reach internal systems?",
  options: [
    {
      id: "vpn",
      name: "Flat VPN",
      icon: "🚇",
      cost: 0,
      blurb: "Once you're on the VPN, you can reach everything",
      why: "One infected laptop on the VPN can reach every system.",
    },
    {
      id: "zones",
      name: "VPN with zones",
      icon: "🧱",
      cost: 30,
      blurb: "The VPN splits the network, so each team reaches only its own zone",
      why: "Zones slow an attacker inside the network, but a stolen session still looks like a real employee.",
      effect: { gate: ["lateral"], stops: "The firewall zones kept the malware away from the production database." },
    },
    {
      id: "zero",
      name: "Zero trust",
      icon: "🛂",
      cost: 60,
      blurb: "Check the user and their device on every request, for each app",
      correct: true,
      why: "Every request has to come from a known person on a healthy, known device, so malware and stolen sessions reach nothing.",
      effect: {
        gate: ["lateral", "session"],
        stops: {
          lateral: "Zero trust checked the user and device on every request, so the malware reached nothing.",
          session: "The session was tied to the employee's laptop, so it didn't work anywhere else.",
        },
      },
    },
  ],
};
