// The real technology behind a story part. A database can be Postgres or Cassandra, a load balancer
// can be Nginx or an AWS Network Load Balancer, and so on. Most of these pick a name you'll hear at
// work and change nothing in the run. A few matter, the way they would in a real design review:
// Cassandra can't hold Rootcart's orders, and an L4 load balancer can't route by URL.

export interface Kind {
  id: string;
  name: string;
  /** What sets it apart, one short line. */
  blurb: string;
}

/** The kinds each part comes in. The first is the default. */
export const KINDS: Record<string, Kind[]> = {
  dns: [
    { id: "route53", name: "Route 53", blurb: "AWS's DNS, with health checks built in" },
    { id: "cloudflare-dns", name: "Cloudflare DNS", blurb: "Fast global DNS, often paired with its CDN" },
  ],
  cdn: [
    { id: "cloudflare", name: "Cloudflare", blurb: "Global CDN with a firewall in the same place" },
    { id: "cloudfront", name: "CloudFront", blurb: "AWS's CDN, pulls files straight from S3" },
    { id: "fastly", name: "Fastly", blurb: "CDN you can program at the edge" },
  ],
  tls: [
    { id: "letsencrypt", name: "Let's Encrypt", blurb: "Free certificates that renew themselves" },
    { id: "acm", name: "AWS Certificate Manager", blurb: "Certificates AWS renews for its load balancers" },
  ],
  waf: [
    { id: "cloudflare-waf", name: "Cloudflare WAF", blurb: "Blocks attacks before they reach your network" },
    { id: "aws-waf", name: "AWS WAF", blurb: "Rules that run on AWS's load balancers and CDN" },
  ],
  lb: [
    { id: "nginx", name: "Nginx", blurb: "L7 reverse proxy: reads each request, routes by URL" },
    { id: "haproxy", name: "HAProxy", blurb: "Very fast, works at L4 or L7" },
    { id: "alb", name: "AWS ALB", blurb: "Managed L7 balancer: routes by path and host" },
    { id: "nlb", name: "AWS NLB", blurb: "Managed L4 balancer: sees only addresses and ports" },
  ],
  gateway: [
    { id: "kong", name: "Kong", blurb: "Open-source gateway built on Nginx, with plugins" },
    { id: "apigw", name: "AWS API Gateway", blurb: "Managed gateway: keys, limits and routes" },
  ],
  limiter: [
    { id: "redis-limiter", name: "Redis counters", blurb: "Counts each caller's requests in Redis" },
    { id: "envoy", name: "Envoy", blurb: "Proxy with rate limits built in" },
  ],
  server: [
    { id: "node", name: "Node.js", blurb: "JavaScript on the server, good at many small requests" },
    { id: "go", name: "Go", blurb: "Small, fast binaries, easy to run many of" },
    { id: "java", name: "Java (Spring)", blurb: "The enterprise standard, big ecosystem" },
    { id: "python", name: "Python (Django)", blurb: "Quick to build with, batteries included" },
  ],
  secrets: [
    { id: "vault", name: "HashiCorp Vault", blurb: "Stores and rotates secrets, runs anywhere" },
    { id: "aws-secrets", name: "AWS Secrets Manager", blurb: "Managed secrets that rotate on a schedule" },
  ],
  mesh: [
    { id: "istio", name: "Istio", blurb: "Full-featured mesh built on Envoy proxies" },
    { id: "linkerd", name: "Linkerd", blurb: "Lighter mesh, quick to set up" },
  ],
  cache: [
    { id: "redis", name: "Redis", blurb: "In-memory store with lists, sets and expiry" },
    { id: "memcached", name: "Memcached", blurb: "Plain key-value cache, very simple" },
  ],
  db: [
    { id: "postgres", name: "Postgres", blurb: "SQL: joins and transactions, one primary for writes" },
    { id: "mysql", name: "MySQL", blurb: "SQL: joins and transactions, very widely used" },
    { id: "mongodb", name: "MongoDB", blurb: "NoSQL documents: flexible records, few joins" },
    { id: "cassandra", name: "Cassandra", blurb: "NoSQL wide-column: huge writes, no multi-row transactions" },
  ],
  svcdb: [
    { id: "postgres", name: "Postgres", blurb: "SQL: joins and transactions" },
    { id: "mongodb", name: "MongoDB", blurb: "NoSQL documents: flexible records" },
    { id: "dynamodb", name: "DynamoDB", blurb: "NoSQL key-value on AWS, scales without servers" },
    { id: "cassandra", name: "Cassandra", blurb: "NoSQL wide-column: huge write volumes" },
  ],
  objstore: [
    { id: "s3", name: "Amazon S3", blurb: "The standard: files by the billion, very cheap" },
    { id: "gcs", name: "Google Cloud Storage", blurb: "Google's object storage, same idea as S3" },
  ],
  warehouse: [
    { id: "snowflake", name: "Snowflake", blurb: "Warehouse that scales storage and compute apart" },
    { id: "bigquery", name: "BigQuery", blurb: "Google's warehouse: pay per query, no servers" },
    { id: "redshift", name: "Redshift", blurb: "AWS's warehouse, close to the rest of AWS" },
  ],
  queue: [
    { id: "sqs", name: "Amazon SQS", blurb: "Managed queue, nothing to run" },
    { id: "rabbitmq", name: "RabbitMQ", blurb: "Queue you run yourself, flexible routing" },
  ],
  bus: [
    { id: "kafka", name: "Kafka", blurb: "A log every service reads at its own pace" },
    { id: "kinesis", name: "Kinesis", blurb: "AWS's managed stream, like Kafka" },
    { id: "pubsub", name: "Google Pub/Sub", blurb: "Managed messages, pushed to each subscriber" },
  ],
  scheduler: [
    { id: "airflow", name: "Airflow", blurb: "Runs DAGs of jobs on a schedule, retries failures" },
    { id: "dagster", name: "Dagster", blurb: "DAGs built around the data each step makes" },
  ],
  logs: [
    { id: "elk", name: "Elasticsearch + Kibana", blurb: "Search every log line, run it yourself" },
    { id: "datadog-logs", name: "Datadog Logs", blurb: "Managed logs next to your metrics" },
    { id: "cloudwatch", name: "CloudWatch Logs", blurb: "AWS's built-in log store" },
  ],
  metrics: [
    { id: "prometheus", name: "Prometheus + Grafana", blurb: "Open-source metrics and dashboards" },
    { id: "datadog", name: "Datadog", blurb: "Managed metrics, dashboards and alerts in one" },
  ],
  alerts: [
    { id: "alertmanager", name: "Alertmanager", blurb: "Alerts from Prometheus rules" },
    { id: "datadog-monitors", name: "Datadog monitors", blurb: "Alerts on any Datadog chart" },
  ],
  tracing: [
    { id: "jaeger", name: "Jaeger", blurb: "Open-source tracing, fed by OpenTelemetry" },
    { id: "datadog-apm", name: "Datadog APM", blurb: "Managed tracing next to your metrics" },
  ],
  oncall: [
    { id: "pagerduty", name: "PagerDuty", blurb: "Pages whoever is on call, escalates if nobody answers" },
    { id: "opsgenie", name: "Opsgenie", blurb: "On-call schedules and paging" },
  ],
  ci: [
    { id: "github-actions", name: "GitHub Actions", blurb: "Runs tests on every pull request" },
    { id: "gitlab-ci", name: "GitLab CI", blurb: "Pipelines built into GitLab" },
    { id: "jenkins", name: "Jenkins", blurb: "The classic, run it yourself" },
  ],
};

/** Parts whose kind follows another part's: every copy of the database is the same database. */
export const KIND_OF: Record<string, string> = { replica: "db", standby: "db", shard: "db" };

export const kindsOf = (part: string): Kind[] => KINDS[part] ?? [];

/** The kind a part runs as on a board: the one chosen, or the default. */
export function kindOn(kinds: Record<string, string> | undefined, part: string): Kind | undefined {
  const id = KIND_OF[part] ?? part;
  const list = kindsOf(id);
  return list.find((k) => k.id === kinds?.[id]) ?? list[0];
}

/** Database kinds without multi-row transactions. */
export const NO_TRANSACTIONS = ["cassandra"];
/** Load balancer kinds that only see addresses and ports. */
export const L4_ONLY = ["nlb"];
