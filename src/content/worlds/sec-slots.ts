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

export const zonesSlot: FlowSlot = {
  id: "zones",
  label: "Network zones",
  tier: "entry",
  question: "Which parts of the system get a public address?",
  options: [
    {
      id: "public",
      name: "Public IPs for all",
      icon: "🌐",
      cost: 0,
      blurb: "The LB, servers and database each get a public address, behind passwords",
      why: "Scanners sweep every public address all day. They find the open database port and start guessing.",
    },
    {
      id: "port",
      name: "Move the DB port",
      icon: "🙈",
      cost: 0,
      blurb: "Keep public IPs, but run the database on port 15432 instead of 5432",
      why: "Scanners check every port, so hiding the number slows nobody down.",
    },
    {
      id: "dmz",
      name: "DMZ + private subnets",
      icon: "🏰",
      cost: 20,
      blurb: "Only the LB is public; servers and the database sit in private subnets",
      correct: true,
      why: "The internet can reach only ports 80 and 443 on the load balancer. The database has no public address to scan.",
      effect: { gate: ["scan"], stops: "The scan found only the load balancer's ports 80 and 443. The database has no public address." },
    },
  ],
};

export const tlsSlot: FlowSlot = {
  id: "tls",
  label: "TLS",
  tier: "fleet",
  question: "Where is traffic encrypted?",
  options: [
    {
      id: "edge",
      name: "TLS at the LB only",
      icon: "🔓",
      cost: 0,
      blurb: "The load balancer decrypts, and plain HTTP runs inside",
      why: "Anyone who gets onto the internal network can read card numbers in plain text.",
    },
    {
      id: "each",
      name: "TLS on every server",
      icon: "🔁",
      cost: 0,
      blurb: "Each server keeps the certificate and does its own handshakes",
      why: "Traffic is encrypted, but each server burns CPU on handshakes and handles 600 requests a second, not 1,000.",
      mod: { unitCapacity: 600 },
      effect: { gate: ["sniff"], stops: "The traffic was encrypted end to end, so the hacked container read nothing." },
    },
    {
      id: "mtls",
      name: "LB + mTLS inside",
      icon: "🔐",
      cost: 30,
      blurb: "The LB ends public TLS; a service mesh encrypts and checks every hop inside",
      correct: true,
      why: "Handshakes from the internet stay on the load balancer, and every hop inside is encrypted and authenticated.",
      effect: { gate: ["sniff"], stops: "Every hop inside was encrypted with mTLS, so the hacked container read nothing." },
    },
  ],
};
