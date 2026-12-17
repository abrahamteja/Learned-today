import type { FlowLevel } from "@/game/level";
import { networkSlot, queriesSlot, secretsSlot, tlsSlot, zonesSlot } from "./sec-slots";

// World 6: Security. Keep the site up and the attackers out. An attack that nothing on the board
// stops is a breach, and a breach ends the run, however healthy the servers look.

const base = { engine: "flow" as const, world: 6 };

export const world6: FlowLevel[] = [
  {
    ...base,
    id: "6-1",
    number: 1,
    title: "Secrets",
    prompt: "Design where an online store keeps its database password.",
    brief: "Code gets copied, and old files turn up. Keep the password out of both.",
    teaches: "Secrets managers, rotation",
    facts: [
      "3,000 requests a second",
      "A server handles 1,000 a second",
      "The code lives in a Git repo that dozens of people clone",
      "Logs are kept for years",
    ],
    spec: { kit: "sec", rate: 3000, sloPct: 99 },
    budget: 180,
    par: 140,
    start: { lb: 1, server: 2 },
    palette: ["server"],
    slots: [secretsSlot],
    waves: [
      {
        title: "The stolen laptop",
        brief: "At 8 seconds a developer's laptop, with a clone of the repo, is stolen.",
        opens: ["secrets"],
        events: [
          {
            at: 8,
            kind: "attack",
            tags: ["repo"],
            breach: "The thief found the database password in config.py and downloaded the customer table.",
            label: "A developer's laptop with the repo on it was stolen.",
          },
        ],
      },
      {
        title: "The old log file",
        brief: "At 6 seconds a debug log from last year, with the password in it, turns up on a forum.",
        events: [
          {
            at: 6,
            kind: "attack",
            tags: ["old-secret"],
            breach: "Last year's password still works, so the attacker logged straight into the database.",
            label: "An old debug log with the password in it turned up on a forum.",
          },
        ],
      },
    ],
    quiz: [
      {
        prompt: "A password rotates every 24 hours, and a copy leaks at a random moment. On average, how long does the copy work?",
        options: [{ text: "1 hour" }, { text: "12 hours", correct: true }, { text: "24 hours" }, { text: "Forever" }],
        why: "A leak lands anywhere in the day, so on average half a day is left before rotation. Never rotating means forever.",
      },
      {
        prompt: "You find an API key committed to Git history. What comes first?",
        options: [
          { text: "Revoke and rotate the key", correct: true },
          { text: "Delete the commit" },
          { text: "Make the repo private" },
        ],
        why: "Assume it's already copied. Revoking makes the copy useless; cleaning history comes after.",
      },
      {
        prompt: "How should a server get its database password?",
        options: [
          { text: "Fetch it from a secrets manager at start-up, with its own identity", correct: true },
          { text: "From an encrypted file whose key is in the same repo" },
          { text: "From the README" },
        ],
        why: "The server proves who it is, and the manager hands over a secret that rotates. Nothing useful sits in the code.",
      },
    ],
    takeaway: "Keep secrets out of code, fetch them from a secrets manager, and rotate them so a leaked copy dies on its own.",
  },
  {
    ...base,
    id: "6-2",
    number: 2,
    title: "Edge security",
    prompt: "A ticket site opens sales for a big concert. Keep it up and keep its database safe.",
    brief: "Bots flood the front door, attackers probe the search box, and someone scans your network.",
    teaches: "WAFs, SQL injection, DMZ and private subnets, TLS and mTLS",
    facts: [
      "2,000 real requests a second",
      "A botnet can add 8,000 more",
      "A server handles 1,000 a second",
      "The search box puts user input into a SQL query",
      "Card numbers travel between the LB and the servers",
    ],
    spec: { kit: "sec", rate: 2000, sloPct: 99 },
    budget: 190,
    par: 150,
    start: { lb: 1, server: 2 },
    palette: ["waf", "server", "fido"],
    slots: [queriesSlot, zonesSlot, tlsSlot],
    waves: [
      {
        title: "The bot flood",
        brief: "A botnet floods the site at 5 seconds, and someone tries a classic SQL injection at 14.",
        opens: ["queries"],
        events: [
          { at: 5, kind: "spike", factor: 5, ramp: 2, bots: true, label: "A botnet is flooding the site!" },
          {
            at: 14,
            kind: "attack",
            tags: ["sqli"],
            breach: "The query ran the attacker's SQL and returned every customer's email.",
            label: "Someone typed ' OR 1=1 -- into the search box.",
          },
        ],
      },
      {
        title: "A new trick",
        brief: "At 6 seconds an attacker hides the injection in an encoding the firewall's rules don't know yet.",
        events: [
          {
            at: 6,
            kind: "attack",
            tags: ["sqli-new"],
            breach: "The disguised injection got past the firewall, and the query dumped the customer table.",
            label: "A disguised SQL injection is coming in.",
          },
        ],
      },
      {
        title: "Scanned and sniffed",
        brief: "At 6 seconds someone scans every public address. At 12, a container inside is hacked and listens to traffic.",
        opens: ["zones", "tls"],
        events: [
          {
            at: 6,
            kind: "attack",
            tags: ["scan"],
            breach: "A scanner found the database's open port and logged in with a leaked password.",
            label: "Someone is scanning every public address you own.",
          },
          {
            at: 12,
            kind: "attack",
            tags: ["sniff"],
            breach: "A hacked container on the internal network read card numbers from plain HTTP.",
            label: "A container inside the network was hacked and is listening.",
          },
        ],
      },
    ],
    quiz: [
      {
        prompt: "8,000 bot requests a second land on top of 2,000 real ones, and a server handles 1,000. Without a firewall, how many servers?",
        options: [{ text: "2" }, { text: "8" }, { text: "10", correct: true }, { text: "20" }],
        why: "10,000 a second over 1,000 each is 10 servers, 8 of them only for bots. Dropping bots at the edge is far cheaper.",
      },
      {
        prompt: "Why do parameterized queries stop SQL injection?",
        options: [
          { text: "The input is sent as data, never as part of the SQL", correct: true },
          { text: "They escape every quote" },
          { text: "They run as a different user" },
        ],
        why: "The query's shape is fixed before the input arrives, so the input can't change what the query does.",
      },
      {
        prompt: "Your queries are parameterized. Why keep the web firewall?",
        options: [
          { text: "It still drops bot floods and attacks on code you haven't fixed yet", correct: true },
          { text: "It makes queries faster" },
          { text: "You don't need it anymore" },
        ],
        why: "Defense in depth: fix the code, and keep a layer at the edge for floods and for the bugs you don't know about.",
      },
    ],
    takeaway: "Drop floods and known attacks at the edge, and fix injection in the code with parameterized queries. Use both layers.",
  },
  {
    ...base,
    id: "6-3",
    number: 3,
    title: "HSM and key management",
    prompt: "Design how a payments company stores the keys that sign card transactions.",
    brief: "Whoever holds the key can sign fake payments. Make sure no one can take it.",
    teaches: "HSMs, key management, PCI audits",
    facts: [
      "3,500 payments a second to sign",
      "A server handles 1,000 a second",
      "Servers run lots of third-party libraries",
      "The card networks audit how PIN keys are stored",
    ],
    spec: { kit: "sec", rate: 3500, sloPct: 99 },
    budget: 320,
    par: 250,
    start: { lb: 1, server: 3 },
    palette: ["server"],
    slots: [
      {
        id: "keys",
        label: "Signing keys",
        tier: "keys",
        question: "Where do the signing keys live?",
        options: [
          {
            id: "file",
            name: "Key file on servers",
            icon: "📄",
            cost: 0,
            blurb: "Each server loads the key from disk at start-up",
            why: "Break into one server and you can copy the key.",
          },
          {
            id: "kms",
            name: "Cloud key service",
            icon: "☁️",
            cost: 30,
            blurb: "A general-purpose KMS signs for the servers; the key never sits on a server",
            why: "Servers can't leak the key, but PIN keys have to live in a payment HSM the card networks approve, and a general KMS isn't one.",
            effect: { gate: ["server-breach"], stops: "The key wasn't on the server, so there was nothing to copy." },
          },
          {
            id: "hsm",
            name: "Payment HSMs",
            icon: "🔒",
            cost: 150,
            blurb: "Dedicated tamper-proof devices: keys are made inside and can never leave",
            correct: true,
            why: "The key never leaves the device, servers only ask it to sign, and the devices are the kind the card networks require.",
            effect: {
              gate: ["server-breach", "audit"],
              stops: {
                "server-breach": "The key lives inside the HSM, so there was nothing to copy.",
                audit: "The auditors checked the HSMs and signed off.",
              },
            },
          },
        ],
      },
    ],
    waves: [
      {
        title: "A hacked server",
        brief: "At 8 seconds an attacker gets a shell on one server through an old library.",
        opens: ["keys"],
        events: [
          {
            at: 8,
            kind: "attack",
            tags: ["server-breach"],
            breach: "The signing key was on the server's disk, so the attacker copied it and can now sign fake payments.",
            label: "An attacker got a shell on a server!",
          },
        ],
      },
      {
        title: "The audit",
        brief: "At 6 seconds the card networks' auditors arrive to check how PIN keys are stored.",
        events: [
          {
            at: 6,
            kind: "attack",
            tags: ["audit"],
            breach: "The audit fails: PIN keys must live in an approved payment HSM, so the card networks cut you off.",
            label: "The auditors are here.",
          },
        ],
      },
    ],
    quiz: [
      {
        prompt: "3,500 signatures a second, and one HSM does 2,000. How many HSMs, if one can fail?",
        options: [{ text: "2" }, { text: "3", correct: true }, { text: "4" }, { text: "7" }],
        why: "2 cover 4,000 a second, and a third keeps you running when one fails. HSMs come in pairs or more for that reason.",
      },
      {
        prompt: "What makes an HSM different from a key file?",
        options: [
          { text: "The key is made inside and can't be exported; the HSM signs for you", correct: true },
          { text: "The key file is encrypted" },
          { text: "It's a faster disk" },
        ],
        why: "Apps send data in and get signatures back. Even an admin can't pull the raw key out.",
      },
      {
        prompt: "In envelope encryption, what does the HSM or KMS hold?",
        options: [
          { text: "The key that wraps the data keys; wrapped data keys sit next to the data", correct: true },
          { text: "Every data key, unwrapped" },
          { text: "The data itself" },
        ],
        why: "The master key never leaves the HSM. Rotating it means rewrapping small data keys, not re-encrypting all the data.",
      },
    ],
    takeaway: "Keep keys where they can't be copied: in HSMs or a key service, never on servers, and use payment HSMs where the rules require them.",
  },
  {
    ...base,
    id: "6-4",
    number: 4,
    title: "Zero trust",
    prompt: "Design how 300 employees of a fintech reach its internal systems.",
    brief: "Passwords get phished and laptops get infected. Being on the network can't be enough.",
    teaches: "Phishing-resistant sign-in, zero trust, lateral movement",
    facts: [
      "300 employees, a few contractors",
      "2,000 requests a second to internal apps",
      "A server handles 1,000 a second",
      "Today: passwords, and a VPN that reaches everything",
    ],
    spec: { kit: "sec", rate: 2000, sloPct: 99 },
    budget: 130,
    par: 100,
    start: { lb: 1, server: 2 },
    palette: ["fido", "server"],
    slots: [networkSlot],
    waves: [
      {
        title: "Phish and pivot",
        brief: "At 5 seconds an employee is phished. At 14, malware on a contractor's laptop starts exploring.",
        opens: ["network"],
        events: [
          {
            at: 5,
            kind: "attack",
            tags: ["phish"],
            breach: "The attacker signed in with the phished password and downloaded the payroll files.",
            label: "An employee typed their password into a fake login page.",
          },
          {
            at: 14,
            kind: "attack",
            tags: ["lateral"],
            breach: "From the contractor's laptop, the malware reached the production database.",
            label: "Malware on a contractor's laptop is scanning the network.",
          },
        ],
      },
      {
        title: "The stolen session",
        brief: "At 6 seconds malware copies a signed-in browser session from an employee's laptop.",
        events: [
          {
            at: 6,
            kind: "attack",
            tags: ["session"],
            breach: "The stolen session worked from the attacker's own computer, so they walked right in.",
            label: "Malware stole a signed-in browser session.",
          },
        ],
      },
    ],
    quiz: [
      {
        prompt: "300 employees, and 3% click a phishing link each month. About how many clicks a year?",
        options: [{ text: "About 9" }, { text: "About 36" }, { text: "About 100", correct: true }, { text: "About 1,000" }],
        why: "300 × 3% is 9 a month, and about 108 a year. Training helps, but you have to assume clicks happen.",
      },
      {
        prompt: "Why do security keys stop phishing when codes from an app don't?",
        options: [
          { text: "The key checks the site's real address, so a fake site gets nothing", correct: true },
          { text: "Their codes are longer" },
          { text: "They expire faster" },
        ],
        why: "A person can type a code into a fake page. A FIDO2 key signs only for the real site, so there's nothing to steal.",
      },
      {
        prompt: "What does zero trust check on every request?",
        options: [
          { text: "Who the user is, and whether their device is known and healthy", correct: true },
          { text: "Only that they're on the VPN" },
          { text: "Only their IP address" },
        ],
        why: "No network is trusted. Each app checks the person and the device every time, so a foothold reaches nothing else.",
      },
    ],
    takeaway: "Use phishing-proof sign-in, and check user and device on every request, so one stolen password or laptop doesn't open everything.",
  },
  {
    ...base,
    id: "6-5",
    number: 5,
    title: "The leaked key",
    boss: true,
    prompt: "It's Black Friday at a big online store, and attackers know it.",
    brief: "Bots, injections, a leaked password and phishing, all on the busiest day. Stay up and stay closed.",
    teaches: "Everything at once: the edge, secrets, safe queries and zero trust",
    facts: [
      "2,000 real requests a second, up 50% at the peak",
      "A botnet can add 9,000 more",
      "A server handles 1,000 a second",
      "The repo was public for an hour last week",
      "Goal: 99% of requests served and no breaches",
    ],
    spec: { kit: "sec", rate: 2000, sloPct: 99 },
    budget: 430,
    par: 340,
    start: { lb: 1, server: 2 },
    palette: ["waf", "server", "fido"],
    slots: [secretsSlot, queriesSlot, networkSlot],
    waves: [
      {
        title: "Doors open",
        brief: "Shoppers and bots arrive at 4 seconds. At 12, someone finds last week's public copy of the repo.",
        opens: ["secrets", "queries"],
        events: [
          { at: 4, kind: "spike", factor: 1.5, ramp: 2, label: "Black Friday is on!" },
          { at: 4, kind: "spike", factor: 4, ramp: 2, bots: true, label: "Bots are flooding the site too!" },
          {
            at: 12,
            kind: "attack",
            tags: ["repo"],
            breach: "The password was in last week's public copy of the repo, and the attacker used it.",
            label: "Someone found a copy of the repo from when it was public.",
          },
        ],
      },
      {
        title: "The attackers adapt",
        brief: "A disguised injection arrives at 6 seconds, and last year's leaked password is tried at 14.",
        events: [
          { at: 4, kind: "spike", factor: 1.5, ramp: 2, label: "The rush continues." },
          {
            at: 6,
            kind: "attack",
            tags: ["sqli-new"],
            breach: "The disguised injection dumped the orders table.",
            label: "A disguised SQL injection is coming in.",
          },
          {
            at: 14,
            kind: "attack",
            tags: ["old-secret"],
            breach: "Last year's leaked password still worked, so the attacker walked into the database.",
            label: "Someone is trying a password from an old leak.",
          },
        ],
      },
      {
        title: "Inside job",
        brief: "At 5 seconds a support agent is phished. At 12, malware steals an employee's signed-in session.",
        opens: ["network"],
        events: [
          { at: 4, kind: "spike", factor: 1.5, ramp: 2, label: "The rush continues." },
          {
            at: 5,
            kind: "attack",
            tags: ["phish"],
            breach: "The phished password let the attacker into the support tools, and every customer's address with them.",
            label: "A support agent typed their password into a fake page.",
          },
          {
            at: 12,
            kind: "attack",
            tags: ["session"],
            breach: "The stolen session opened the staff tools from the attacker's computer.",
            label: "Malware stole an employee's signed-in session.",
          },
        ],
      },
    ],
    quiz: [
      {
        prompt: "3,000 real requests a second plus 9,000 from bots, a firewall drops the bots, and a server takes 1,000. How many servers?",
        options: [{ text: "1" }, { text: "3", correct: true }, { text: "8" }, { text: "11" }],
        why: "With bots dropped at the edge, only the 3,000 real requests reach the servers.",
      },
      {
        prompt: "A key leaked. In what order do you respond?",
        options: [
          { text: "Revoke it, rotate it, then check the logs for what it touched", correct: true },
          { text: "Check the logs first, and revoke it tomorrow" },
          { text: "Delete the repo" },
        ],
        why: "Stop the bleeding first. Every minute a leaked key works, it can be used.",
      },
      {
        prompt: "Which pair stops both phishing and stolen sessions?",
        options: [
          { text: "Security keys and zero trust", correct: true },
          { text: "Longer passwords and a VPN" },
          { text: "A web firewall and backups" },
        ],
        why: "Security keys make phished passwords useless, and checking the device on every request makes a stolen session useless.",
      },
    ],
    takeaway: "Defense in depth: drop bots at the edge, keep secrets rotating, parameterize queries, and trust no one by default.",
  },
];
