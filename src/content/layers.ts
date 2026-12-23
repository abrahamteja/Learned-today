// The foundation before building anything: the seven layers a request passes through, from the
// app you type into down to light in a cable, and back up on the other side. The OSI model is a
// way of naming those steps. Real networks blur a few of them (TLS runs on top of TCP, and the
// internet's own model folds layers 5 to 7 into one), but the names are what engineers use in a
// design review: "that's an L4 load balancer", "that's a layer 7 rule".

export interface Layer {
  number: number;
  name: string;
  /** What it does, one or two sentences. */
  job: string;
  /** An everyday comparison: sending a letter. */
  like: string;
  /** Real things that work at this layer. */
  examples: string[];
  /** Parts and choices in the game that work here. */
  inGame: string;
  /** What this layer wraps around the message on the way down. */
  wrap: string;
}

/** Top to bottom: the order a request goes down on your side. */
export const LAYERS: Layer[] = [
  {
    number: 7,
    name: "Application",
    job: "The language two programs speak: a browser asks for a page in HTTP, a phone looks up a name in DNS.",
    like: "The words of the letter itself.",
    examples: ["HTTP", "DNS", "email (SMTP)"],
    inGame: "DNS, the CDN, the web firewall, the API gateway, an L7 load balancer like Nginx, and your app servers.",
    wrap: "GET /plants",
  },
  {
    number: 6,
    name: "Presentation",
    job: "Puts the data in a shape both sides understand, and can compress and encrypt it. HTTPS encryption (TLS) is usually placed here.",
    like: "Translating the letter and sealing it in a tamper-proof envelope.",
    examples: ["TLS encryption", "JSON", "gzip"],
    inGame: "HTTPS on the customer connection, and mTLS between your services.",
    wrap: "🔒 TLS",
  },
  {
    number: 5,
    name: "Session",
    job: "Opens, keeps and closes a conversation between two programs, so a long exchange doesn't start over each time.",
    like: "Staying on the same phone call instead of hanging up after every sentence.",
    examples: ["login sessions", "WebSockets", "TLS session reuse"],
    inGame: "Where logged-in sessions live, so any app server can serve any customer.",
    wrap: "session",
  },
  {
    number: 4,
    name: "Transport",
    job: "Gets data from one program to another, by port number. TCP checks every piece arrives, in order. UDP is faster but may drop pieces.",
    like: "Tracked, signed-for mail (TCP) against a postcard (UDP).",
    examples: ["TCP port 443", "UDP for video calls"],
    inGame: "An L4 load balancer like the AWS NLB, which sees only addresses and ports.",
    wrap: "TCP :443",
  },
  {
    number: 3,
    name: "Network",
    job: "Moves packets between networks by IP address. Routers pick the path, hop by hop, across the internet.",
    like: "The zip code, and the postal routes between cities.",
    examples: ["IP addresses", "routers", "subnets"],
    inGame: "Regions, and DNS failover sending customers to another region's address.",
    wrap: "IP → 203.0.113.10",
  },
  {
    number: 2,
    name: "Data link",
    job: "Moves frames between machines on the same local network, by hardware (MAC) address.",
    like: "The mail carrier who walks one street.",
    examples: ["Ethernet", "Wi-Fi", "switches"],
    inGame: "Inside the data center. Your cloud provider runs this for you.",
    wrap: "Ethernet frame",
  },
  {
    number: 1,
    name: "Physical",
    job: "The bits themselves, as signals: light in fiber, electricity in copper, radio waves through the air.",
    like: "The roads and the trucks.",
    examples: ["fiber", "copper cable", "Wi-Fi and 5G radio"],
    inGame: "Data centers and racks. A power cut or a cut cable takes parts out.",
    wrap: "0101…",
  },
];

export interface LayerQuestion {
  /** The thing to place, like "An AWS NLB". */
  thing: string;
  layer: number;
  why: string;
}

/** Which layer does it work at? */
export const LAYER_QUIZ: LayerQuestion[] = [
  { thing: "An AWS NLB spreading connections over servers", layer: 4, why: "It only sees addresses and ports, so it works at the transport layer: an L4 load balancer." },
  { thing: "Nginx sending /checkout to the payments service", layer: 7, why: "Reading the URL means reading the HTTP request: the application layer, an L7 load balancer." },
  { thing: "HTTPS encrypting a customer's password", layer: 6, why: "Encryption is the presentation layer's job in the OSI model, even though TLS runs on top of TCP." },
  { thing: "A router sending a packet to 203.0.113.10", layer: 3, why: "Routing by IP address is the network layer." },
  { thing: "A switch passing a frame to the next machine on the rack", layer: 2, why: "Switches forward frames by MAC address on one local network: the data link layer." },
  { thing: "A backhoe cutting the fiber outside a data center", layer: 1, why: "No signal at all: the physical layer. Every layer above it goes dark too." },
];

export const LAYERS_KEY = "learned-today:layers:v1";
