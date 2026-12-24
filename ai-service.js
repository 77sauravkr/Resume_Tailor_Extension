// ai-service.js - Resume parsing, JD match analysis, honest JD tailoring, cover letters and screening answers.
// Works with the user's own Gemini / Groq key; every feature has a deterministic offline fallback.

const TECH_TERMS = [
  // languages
  "Java", "JavaScript", "TypeScript", "Python", "Go", "Golang", "C", "C++", "C#", "Rust", "Kotlin", "Swift", "Ruby", "PHP", "Scala", "R", "SQL", "Bash",
  // web
  "React", "React.js", "Angular", "Vue", "Next.js", "Node.js", "Express", "Express.js", "Django", "Flask", "FastAPI", "Spring", "Spring Boot", ".NET",
  "HTML", "CSS", "Tailwind CSS", "Redux", "GraphQL", "REST", "REST APIs", "gRPC", "WebSockets", "Microservices",
  // data
  "MySQL", "PostgreSQL", "MongoDB", "Redis", "Elasticsearch", "DynamoDB", "Cassandra", "NoSQL", "Kafka", "RabbitMQ", "Spark", "Hadoop", "Airflow", "Snowflake", "Pandas", "NumPy",
  // cloud / devops
  "AWS", "GCP", "Azure", "Docker", "Kubernetes", "Terraform", "Ansible", "Jenkins", "CI/CD", "GitHub Actions", "Linux", "Unix", "Git", "Nginx", "Prometheus", "Grafana",
  // ai
  "Machine Learning", "Deep Learning", "NLP", "LLM", "TensorFlow", "PyTorch", "scikit-learn", "OpenCV", "OpenAI", "Generative AI",
  // practices
  "Agile", "Scrum", "TDD", "Unit Testing", "Integration Testing", "System Design", "Distributed Systems", "Data Structures", "Algorithms", "OOP",
  "Object-Oriented Programming", "DBMS", "Operating Systems", "Networking", "Security", "OAuth", "JWT", "Selenium", "Jest", "JUnit", "Postman", "Jira",
  "Debugging", "Code Review", "Cloud Computing", "DevOps", "SDLC", "Android", "iOS", "React Native", "Flutter",
  "Test Automation", "Automation Frameworks", "Test Plans", "Test Cases", "Software Testing", "Quality Assurance", "QA", "Performance Testing",
  "Design Patterns", "Troubleshooting", "Scalability", "Concurrency", "Multithreading", "Object-Oriented Design", "API Design", "Cloud Infrastructure",
  "Monitoring", "Logging", "Load Balancing", "Caching", "Message Queues", "Event-Driven", "Serverless", "Lambda", "S3", "EC2", "Pytest", "Cypress", "Playwright",
  "Maven", "Gradle", "Bitbucket", "GitLab", "Shell Scripting", "Data Modeling", "ETL", "Big Data", "Statistics", "Excel", "Tableau", "Power BI",
  // cloud, platform, monitoring
  "Helm", "ArgoCD", "CloudFormation", "CloudWatch", "ECS", "EKS", "AKS", "GKE", "SQS", "SNS", "IAM", "Kinesis", "Azure DevOps", "OpenShift", "Rancher", "Podman", "Istio", "Pulumi",
  "HashiCorp Vault", "CircleCI", "Travis CI", "TeamCity", "Datadog", "New Relic", "Splunk", "Kibana", "ELK Stack", "OpenTelemetry", "Jaeger", "PagerDuty", "Nagios", "Zabbix",
  "Heroku", "Vercel", "Netlify", "Cloudflare", "Firebase", "Supabase", "PowerShell", "Windows Server", "Infrastructure as Code", "GitOps", "Site Reliability Engineering",
  "Observability", "High Availability", "Disaster Recovery", "Incident Management", "Root Cause Analysis", "Performance Optimization", "TCP/IP", "DNS", "VPN", "Firewalls",
  // storage, virtualization
  "SAN", "NAS", "iSCSI", "Fibre Channel", "NVMe", "NVMe/TCP", "NVMe-oF", "Ceph", "NFS", "ZFS", "RAID", "GlusterFS", "MinIO", "Object Storage", "Block Storage", "Distributed Storage",
  "Software-Defined Storage", "KVM", "VMware", "Hyper-V", "Proxmox", "OpenStack", "CloudStack", "Virtualization",
  // data
  "Oracle Database", "SQL Server", "MariaDB", "SQLite", "Neo4j", "Memcached", "BigQuery", "Redshift", "Databricks", "dbt", "Hive", "Flink", "PySpark", "ClickHouse", "Cosmos DB", "Firestore",
  "Looker", "Matplotlib", "Data Warehousing", "Data Pipelines", "Data Analysis", "Data Science", "Stored Procedures", "Query Optimization",
  // backend, frontend, mobile
  "Hibernate", "JPA", "Spring Security", "Spring Cloud", "NestJS", "Laravel", "Ruby on Rails", "ASP.NET", "Entity Framework", "SQLAlchemy", "Prisma", "Celery", "Tomcat", "Swagger", "OpenAPI", "SOAP",
  "Protobuf", "Perl", "Dart", "MATLAB", "Objective-C", "Elixir", "Groovy", "Vite", "Webpack", "Material UI", "Bootstrap", "jQuery", "Sass", "Svelte", "Nuxt.js", "Storybook", "Figma", "WebRTC",
  "Responsive Design", "SwiftUI", "Jetpack Compose", "Domain-Driven Design", "Clean Architecture", "SOLID", "SSO", "SAML", "RBAC", "Encryption", "OWASP", "Embedded Systems", "IoT",
  // testing
  "Regression Testing", "API Testing", "Manual Testing", "Functional Testing", "End-to-End Testing", "Load Testing", "Smoke Testing", "Security Testing", "Penetration Testing", "BDD",
  "Appium", "TestNG", "Cucumber", "Mocha", "Vitest", "JMeter", "k6", "Gatling", "Robot Framework", "REST Assured", "Mockito", "Puppeteer", "SonarQube", "TestRail",
  // ai
  "RAG", "LangChain", "LangGraph", "LlamaIndex", "Hugging Face", "Prompt Engineering", "Fine-Tuning", "Computer Vision", "Embeddings", "Vector Databases", "AI Agents", "MCP", "MLOps", "MLflow",
  "Kubeflow", "SageMaker", "Vertex AI", "Azure OpenAI", "Keras", "XGBoost", "Reinforcement Learning", "Feature Engineering", "A/B Testing", "CUDA", "Jupyter",
  // mobile
  "MVVM", "Retrofit", "Dagger", "Coroutines", "Android SDK", "Android Studio", "UIKit", "Core Data", "Xcode", "TestFlight", "CocoaPods",
  // security
  "SIEM", "SOC", "SOC 2", "Burp Suite", "Threat Modeling", "Nessus", "Wireshark", "Nmap", "Metasploit", "Kali Linux", "ISO 27001", "NIST", "PCI DSS", "Vulnerability Management", "Vulnerability Assessment",
  "Incident Response", "Zero Trust", "CrowdStrike", "Microsoft Sentinel", "Active Directory",
  // embedded, hardware, networks
  "RTOS", "FreeRTOS", "CAN bus", "I2C", "SPI", "UART", "MQTT", "Modbus", "ARM Cortex", "Device Drivers", "Linux Kernel", "Embedded C", "Embedded Linux", "Yocto", "Firmware", "FPGA", "Verilog", "VHDL", "STM32", "ESP32",
  "Arduino", "Raspberry Pi", "BGP", "OSPF", "VLAN", "CCNA",
  // .NET
  ".NET Core", "ASP.NET Core", "ASP.NET MVC", "SignalR", "Blazor", "LINQ", "WPF",
  // more frontend and backend
  "WCAG", "Web Accessibility", "Web Vitals", "Zustand", "React Query", "RxJS", "NgRx", "Three.js", "D3.js", "ESLint", "Micro Frontends", "Server-Side Rendering", "Chakra UI", "Ant Design",
  "NATS", "Temporal", "Envoy", "Traefik", "CQRS", "Event Sourcing", "API Gateway", "Keycloak", "Auth0", "Okta", "Quarkus", "Micronaut", "JDBC", "tRPC", "Sequelize", "TypeORM", "Mongoose", "Solidity", "Unreal Engine", "OpenGL",
  // more data
  "Delta Lake", "Informatica", "SSIS", "Azure Data Factory", "AWS Glue", "Airbyte", "Fivetran", "Dagster", "Alteryx", "Qlik", "SPSS", "VBA", "Google Analytics", "Mixpanel", "Amplitude",
  // product work
  "Product Roadmap", "Stakeholder Management", "User Research", "User Stories", "Requirements Gathering", "Wireframing", "PRD", "OKRs",
  // ways of working
  "Kanban", "Confluence", "Version Control", "Pair Programming", "Salesforce", "ServiceNow", "SAP"
];

const ALIASES = { "golang": "Go", "react": "React.js", "reactjs": "React.js", "node": "Node.js", "nodejs": "Node.js", "express": "Express.js", "js": "JavaScript", "ts": "TypeScript", "rest api": "REST APIs", "k8s": "Kubernetes", "postgres": "PostgreSQL", "ml": "Machine Learning",
  "restful": "REST APIs", "nextjs": "Next.js", "vue.js": "Vue", "vuejs": "Vue", "nest.js": "NestJS", "argo cd": "ArgoCD", "mssql": "SQL Server", "elk": "ELK Stack", "k8": "Kubernetes",
  "tailwind": "Tailwind CSS", "e2e testing": "End-to-End Testing", "llms": "LLM", "genai": "Generative AI", "gen ai": "Generative AI", "iac": "Infrastructure as Code", "sre": "Site Reliability Engineering",
  "finetuning": "Fine-Tuning", "vector database": "Vector Databases", "ai agent": "AI Agents", "nuxt": "Nuxt.js", "scss": "Sass", "ddd": "Domain-Driven Design", "prds": "PRD", "core web vitals": "Web Vitals", "wcag 2.1": "WCAG", "threat modelling": "Threat Modeling", "cortex-m": "ARM Cortex",
  "microservice": "Microservices", "design pattern": "Design Patterns", "data pipeline": "Data Pipelines" };
// Other spellings that are safe to look for in a job post ("node" or "ml" alone are too vague).
const JD_ALIASES = ["reactjs", "nodejs", "nextjs", "vuejs", "vue.js", "nest.js", "rest api", "restful", "k8s", "postgres", "argo cd", "mssql", "tailwind", "e2e testing", "llms", "genai", "gen ai",
  "nuxt", "scss", "ddd", "prds", "core web vitals", "threat modelling", "cortex-m", "vector database", "ai agent", "microservice", "design pattern", "data pipeline"];

const esc = s => s.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
// Words that also mean something else in plain English ("at the helm", "excel at", "San Jose") only count with this exact spelling.
const CASE_SENSITIVE = new Set(["Go", "R", "C", "Swift", "Rust", "Ruby", "Scala", "Spring", "Express", "Jest", "Kotlin", "Flutter", "Excel", "Spark", "Helm", "SAN", "NAS", "RAID", "IAM", "ECS", "SNS",
  "Hive", "Flink", "dbt", "Dart", "Perl", "Elixir", "Groovy", "Vite", "Bootstrap", "Sass", "SOAP", "SOLID", "RAG", "MCP", "SAP", "Celery", "Tomcat", "Cucumber", "Mocha", "Puppeteer", "Prisma", "Rancher", "Looker", "Heroku", "Retrofit", "Dagger", "Coroutines", "SIEM", "SOC", "NIST", "SPI", "LINQ", "NATS", "Temporal", "Envoy", "Informatica", "Amplitude", "Mongoose", "PRD"]);
// "Go to market" and "R&D" are not languages.
const NOT_AFTER = { Go: "|[- ]to\\b|[- ]live\\b|[- ]above\\b", R: "|\\s?&" };
const RE_CACHE = new Map();
const termRe = t => {
  if (!RE_CACHE.has(t)) RE_CACHE.set(t, new RegExp(`(^|[^A-Za-z0-9_+#${t === "R" ? "&" : ""}])${esc(t)}(?![A-Za-z0-9_+#]${NOT_AFTER[t] || ""})`, CASE_SENSITIVE.has(t) ? "" : "i"));
  return RE_CACHE.get(t);
};
// Longest names first, so "Spring Boot" is one name and never "Spring" plus a loose "Boot".
const LONGEST_FIRST = [...new Set([...TECH_TERMS, ...JD_ALIASES])].sort((a, b) => b.length - a.length);
// Every technology named in a text, as whole names with their position.
function techSpans(text) {
  let rest = String(text || "");
  const out = [];
  for (const t of LONGEST_FIRST) {
    for (let m; (m = termRe(t).exec(rest));) {
      const start = m.index + m[1].length, end = m.index + m[0].length;
      out.push({ term: canon(t), start, end });
      rest = rest.slice(0, start) + "\u0001".repeat(end - start) + rest.slice(end);
    }
  }
  return out.sort((a, b) => a.start - b.start);
}
// What a job says it does NOT need ("We do not use PHP", "No Java experience required") is no requirement.
// The rest of the sentence after "but" or "if" stays, and so do soft lines such as "you don't need to be an expert in Go".
const STOP = "(?=[.;!?](?:\\s|$)|\\n|,?\\s+(?:but|however|though|although|if|because|as|since|unless|and\\s+(?:we|you))\\b|,\\s*(?:we|you|just|only)\\b|$)";
// GAP never crosses into another statement, so "Java is required but Spring is not required" drops only Spring.
const GAP = "(?:(?!\\b(?:but|while|however|though|is|are|required?|must|needs?|have|has|use)\\b)[^.;,\\n]){1,60}?";
const NOT = "(?:not|isn[\u2019']?t|aren[\u2019']?t)";
const NOT_ASKED = [
  new RegExp(`\\b(?:(?:do|does|did|will|would)\\s?(?:not|n[\u2019']t)|don[\u2019']?t|doesn[\u2019']?t|won[\u2019']?t|never|no longer)\\s+(?:actually\\s+|currently\\s+|really\\s+)?(?:do|use|need|require|expect|support|want|work with|look for|have to know)\\b(?!\\s+(?:to be\\b|every|all\\b|each|an? expert|\\d|a degree|years))[^\\n]{0,200}?${STOP}`, "gi"),
  new RegExp(`\\bno need (?:to know|for|to have)\\b[^.;,\\n]{1,60}`, "gi"),
  new RegExp(`\\b(?:no|not looking for)\\s+(?!\\d)(?:prior\\s+|previous\\s+|specific\\s+)?(?:${GAP}\\s|(?:(?!\\band\\b)${GAP.replace("{1,60}?", "")}){1,60}?\\s(?:is|are)\\s+)(?:required|needed|necessary|expected)\\b`, "gi"),
  /\bno\s+[^\s.;,!?]+(?=\s*(?:[.;,!?]|$|\n|(?:and|or|but|here)\b))/gi,
  new RegExp(`(?:^|(?<=[.;,!?\\n(]\\s*|\\b(?:but|and|while)\\s+))${GAP}\\s(?:(?:is|are)\\s+)?${NOT}\\s+(?:strictly\\s+)?(?:required|needed|necessary|mandatory|a must|a requirement)\\b`, "gi")
];
const SOFT_NO = /\b(?:every(?:thing|one)?|all of|experts?)\b/i;   // "we do not expect you to know everything here: Java, Go"
const askedOnly = jd => NOT_ASKED.reduce((t, re) => t.replace(re, m => (SOFT_NO.test(m) ? m : " ".repeat(m.length))), String(jd || ""));
// Parts of a job post that are only "nice to have": a section under such a heading, or a sentence that says so.
const NICE_HEAD = /^[^A-Za-z]*(?:nice[- ]to[- ]haves?|good[- ]to[- ]haves?|preferred(?: qualifications| skills| experience| requirements)?|bonus(?: points| skills)?|desir(?:able|ed)(?: skills| qualifications)?|optional(?: skills)?|(?:it[\u2019']?s |a |huge |big )*plus(?:es)?(?: if you.*)?|what would be (?:nice|a plus)|extra credit)\b[^.\n]{0,30}$/i;
const ANY_HEAD = /^[^A-Za-z]*(?:(?:minimum |basic |key |main |your |the |our |technical |required |core )*(?:requirements?|responsibilit\w+|qualifications?|skills?|must[- ]haves?|duties|benefits|perks|role|stack|tech stack|team|experience)|about\b.*|what (?:you|we)\b.*|who you are|why\b.*|how to apply|we offer.*|must have.*)[^.\n]{0,20}$/i;
const NICE_LINE = /\b(nice[- ]to[- ]have|good[- ]to[- ]have|(?:is|are|would be|as) (?:a |an )?(?:big |huge |strong |definite |added )?(?:plus|bonus|advantage)|bonus points|preferred|preferably|desirable|ideally|optional)\b/i;
const MUST_LINE = /\b(must|required|requires?|mandatory|essential|strong experience|minimum)\b/i;
function splitMustNice(jd) {
  const must = [], nice = [];
  let section = false;
  for (const line of askedOnly(jd).split(/\n+/)) {
    const l = line.trim();
    if (!l) continue;
    if (l.length < 70 && NICE_HEAD.test(l)) { section = true; nice.push(l); continue; }
    if (l.length < 70 && ANY_HEAD.test(l)) { section = false; must.push(l); continue; }
    for (const whole of l.split(/(?<=[.;!?])\s+/)) {
      // "Docker (nice to have), Java": the note is about the item right before it
      const sentence = whole.replace(/([^,;:()]+)\(([^()]*)\)/g, (m, item, noteText) => (NICE_LINE.test(noteText) && !MUST_LINE.test(noteText) ? (nice.push(item), " ") : m));
      const mixed = NICE_LINE.test(sentence) && MUST_LINE.test(sentence);
      for (const part of mixed ? sentence.split(/,\s+|\s+(?:but|and|while)\s+/) : [sentence]) (section || NICE_LINE.test(part) && !MUST_LINE.test(part) ? nice : must).push(part);
    }
  }
  return { must: must.join("\n"), nice: nice.join("\n") };
}
// A "nice to have" counts half as much as a "must have" in the score.
const weightOf = r => (r.nice ? 0.5 : 1);
const scoreOf = (reqs, hit) => { const all = reqs.reduce((n, r) => n + weightOf(r), 0); return all ? Math.round(100 * reqs.filter(hit).reduce((n, r) => n + weightOf(r), 0) / all) : null; };

// Same skill, different wording in a resume (DSA = data structures + algorithms, etc.)
const ALT = { "html": ["html5"], "css": ["css3"], "data structures": ["dsa"], "algorithms": ["dsa"], "object-oriented design": ["oop", "object-oriented", "object oriented"], "object-oriented programming": ["oop"],
  "debugging": ["debug", "debugged"], "troubleshooting": ["debug", "debugged", "troubleshoot", "troubleshot"], "unit testing": ["unit test", "unit tests"], "integration testing": ["integration test", "integration tests"],
  "test automation": ["automation test", "automated test", "automated tests", "automated testing"], "software testing": ["testing", "tests"], "code review": ["code reviews"], "caching": ["cache", "cached"],
  "end-to-end testing": ["end-to-end tests", "e2e tests"], "regression testing": ["regression tests"], "load testing": ["load tests"], "performance optimization": ["performance tuning"],
  "rest apis": ["rest api", "restful"], "microservices": ["microservice"], "cloud computing": ["cloud"], "operating systems": ["os,", " os "], "api design": ["rest api"] };
// Practices and concepts. Everything else in the list above is a named tool: writing a tool into a job or project claims
// it was used there, so that needs the user's word (see skill-uses.js). A practice may also go where a bullet already describes it.
const PRACTICES = new Set(["rest", "rest apis", "microservices", "nosql", "machine learning", "deep learning", "nlp", "llm", "generative ai", "agile", "scrum", "tdd", "unit testing", "integration testing", "system design",
  "distributed systems", "data structures", "algorithms", "oop", "object-oriented programming", "dbms", "operating systems", "networking", "security", "debugging", "code review", "cloud computing", "devops", "sdlc",
  "test automation", "automation frameworks", "test plans", "test cases", "software testing", "quality assurance", "qa", "performance testing", "design patterns", "troubleshooting", "scalability", "concurrency", "multithreading",
  "object-oriented design", "api design", "cloud infrastructure", "monitoring", "logging", "load balancing", "caching", "message queues", "event-driven", "serverless", "shell scripting", "data modeling", "etl", "big data", "statistics",
  "infrastructure as code", "gitops", "site reliability engineering", "observability", "high availability", "disaster recovery", "incident management", "root cause analysis", "performance optimization", "virtualization",
  "object storage", "block storage", "distributed storage", "software-defined storage", "data warehousing", "data pipelines", "data analysis", "data science", "stored procedures", "query optimization", "responsive design",
  "domain-driven design", "clean architecture", "solid", "rbac", "sso", "encryption", "embedded systems", "iot", "regression testing", "api testing", "manual testing", "functional testing", "end-to-end testing", "load testing",
  "smoke testing", "security testing", "penetration testing", "bdd", "rag", "prompt engineering", "fine-tuning", "computer vision", "embeddings", "vector databases", "ai agents", "mlops", "reinforcement learning",
  "feature engineering", "a/b testing", "mvvm", "threat modeling", "vulnerability management", "vulnerability assessment", "incident response", "zero trust", "device drivers", "firmware",
  "web accessibility", "web vitals", "micro frontends", "server-side rendering", "cqrs", "event sourcing", "product roadmap", "stakeholder management", "user research", "user stories", "requirements gathering",
  "wireframing", "prd", "okrs", "kanban", "version control", "pair programming", "ci/cd"]);
const PRACTICE_WORDS = /\b(testing|tests?|design|development|engineering|management|architecture|analysis|methodolog\w*|programming|systems?|automation|security|monitoring|practices?|patterns?|debugging|review|planning|documentation|learning|computing|processing|modell?ing|optimi[sz]ation|integration|deployment|scalability|apis?)\b/i;
const VOCAB = new Set(TECH_TERMS.map(t => t.toLowerCase()));
function isTool(term) {
  const k = canon(String(term)).toLowerCase();
  if (PRACTICES.has(k)) return false;
  if (VOCAB.has(k)) return true;
  return !PRACTICE_WORDS.test(term) && /[A-Z0-9+#.]/.test(String(term));   // a name the AI scan found that is not in the list
}
const canon = t => ALIASES[t.toLowerCase()] || t;

// Skills a candidate can pick up well enough to discuss in an interview within hours to a few days.
// They count as "quick" gaps: Safe mode adds them (marked as familiar, never "expert"). Everything else without evidence stays out.
const QUICK = new Set(["agile", "scrum", "jira", "sdlc", "code review", "debugging", "troubleshooting", "security", "monitoring", "logging", "devops",
  "ci/cd", "jenkins", "github actions", "gitlab", "bitbucket", "git", "postman", "linux", "unix", "shell scripting", "bash", "docker", "nginx",
  "rest", "rest apis", "api design", "microservices", "unit testing", "integration testing", "software testing", "test cases", "test plans",
  "test automation", "automation frameworks", "quality assurance", "qa", "tdd", "caching", "load balancing", "message queues", "event-driven", "serverless",
  "aws", "azure", "gcp", "lambda", "s3", "ec2", "cloud computing", "cloud infrastructure", "oauth", "jwt", "html", "css", "excel", "statistics",
  "selenium", "jest", "junit", "pytest", "cypress", "playwright", "maven", "gradle", "tailwind css", "redux", "design patterns", "object-oriented design", "performance testing",
  "kanban", "confluence", "version control", "swagger", "openapi", "regression testing", "api testing", "manual testing", "functional testing", "end-to-end testing", "smoke testing", "bdd", "testng", "mocha", "vitest",
  "cucumber", "testrail", "storybook", "vite", "webpack", "sass", "bootstrap", "jquery", "material ui", "figma", "responsive design", "heroku", "vercel", "netlify", "firebase", "circleci", "datadog", "new relic", "splunk",
  "kibana", "cloudwatch", "observability", "prompt engineering", "jupyter", "root cause analysis", "infrastructure as code", "sonarqube", "eslint", "web vitals", "wcag", "web accessibility", "user stories", "wireframing"]);
// Quick only when the resume already shows the neighbouring skill (e.g. Angular if you know React).
const QUICK_IF = [[/^(angular|vue)$/i, /react|javascript|typescript/i], [/^(spring|spring boot)$/i, /\bjava\b/i], [/^(flask|fastapi|django)$/i, /python/i],
  [/^typescript$/i, /javascript/i], [/^(postgresql|mysql|mongodb|redis|sql|nosql|dynamodb|elasticsearch)$/i, /sql|mongo|database|dbms/i], [/^(express|express\.js|node\.js)$/i, /javascript|node/i],
  [/^(sqlite|mariadb|sql server|oracle database|stored procedures|query optimization)$/i, /sql/i], [/^(hibernate|jpa|spring security|mockito)$/i, /\bjava\b|spring/i], [/^nestjs$/i, /node/i], [/^(sequelize|mongoose|typeorm)$/i, /node/i], [/^(zustand|react query|chakra ui|ant design)$/i, /react/i], [/^(asp\.net core|asp\.net mvc|linq|\.net core)$/i, /\.net|c#/i], [/^jdbc$/i, /\bjava\b/i], [/^(sqlalchemy|matplotlib)$/i, /python/i]];
const isQuick = (term, have) => QUICK.has(String(term).toLowerCase()) || QUICK_IF.some(([a, b]) => a.test(term) && b.test(have || ""));

// Which kind of work a tool belongs to. Inside the job or project the user named, a tool is written only into a bullet
// about the same kind of work: next to a tool of its family ("AWS" -> "AWS and Docker") or, failing that, as "using Docker".
const FAMILIES = [
  { terms: ["docker", "kubernetes", "aws", "gcp", "azure", "ec2", "ecs", "eks", "aks", "gke", "s3", "lambda", "iam", "terraform", "ansible", "jenkins", "ci/cd", "github actions", "gitlab", "helm", "argocd", "cloudformation", "pulumi",
      "circleci", "travis ci", "teamcity", "azure devops", "openshift", "rancher", "podman", "nginx", "linux", "unix", "heroku", "vercel", "netlify", "cloudflare", "istio", "hashicorp vault"],
    cue: /\b(deploy\w*|container\w*|pipeline\w*|infrastructure|cloud|hosting|hosted|releases?|nightly builds?)\b/i },
  { terms: ["prometheus", "grafana", "datadog", "new relic", "splunk", "kibana", "elk stack", "opentelemetry", "jaeger", "cloudwatch", "nagios", "zabbix", "pagerduty"], cue: /\b(monitor\w*|metrics|alerts?|logs|logging|observability|uptime|incidents?|production issues)\b/i },
  { terms: ["kafka", "rabbitmq", "sqs", "sns", "kinesis", "celery"], cue: /\b(queue\w*|events?|event-driven|stream\w*|messag(?:es|ing)|async\w*|notifications?|background jobs?)\b/i },
  { terms: ["sql", "postgresql", "mysql", "mongodb", "redis", "dynamodb", "cassandra", "elasticsearch", "snowflake", "sqlite", "mariadb", "sql server", "oracle database", "neo4j", "memcached", "bigquery", "redshift", "clickhouse",
      "cosmos db", "firestore", "firebase", "supabase", "prisma", "hibernate", "jpa", "jdbc", "sqlalchemy", "sequelize", "typeorm", "mongoose"], cue: /\b(databases?|quer(?:y|ies)|schemas?|indexing|data models?|stored|records)\b/i },
  { terms: ["react", "react.js", "angular", "vue", "next.js", "nuxt.js", "svelte", "redux", "html", "css", "tailwind css", "typescript", "javascript", "jquery", "sass", "bootstrap", "material ui", "webpack", "vite", "storybook", "figma", "zustand", "react query", "rxjs", "ngrx", "three.js", "d3.js", "chakra ui", "ant design", "blazor"],
    cue: /\b(ui|components?|front-?end|web apps?|web applications?|pages?|interfaces?|responsive|dashboards?|websites?|storefront)\b/i },
  { terms: ["node.js", "express", "express.js", "nestjs", "django", "flask", "fastapi", "spring", "spring boot", "spring cloud", ".net", "asp.net", "entity framework", "laravel", "ruby on rails", "graphql", "grpc",
      "swagger", "openapi", "tomcat", "protobuf", "soap", "websockets", ".net core", "asp.net core", "asp.net mvc", "signalr", "quarkus", "micronaut", "trpc"], cue: /^(?!.*\bdeploy).*\b(apis?|endpoints?|(?:backend|web) services?|microservices?|servers?|back-?end)\b/i },
  { terms: ["oauth", "jwt", "saml", "spring security"], cue: /\b(login|sign-?in|authentication|authorization|user accounts?)\b/i },
  { terms: ["jest", "junit", "pytest", "selenium", "cypress", "playwright", "postman", "mocha", "vitest", "testng", "mockito", "cucumber", "appium", "robot framework", "rest assured", "puppeteer", "jmeter", "k6", "gatling", "sonarqube", "testrail"],
    cue: /\b(tests?|testing|qa|coverage|regressions?)\b/i },
  { terms: ["san", "nas", "iscsi", "fibre channel", "nvme", "nvme/tcp", "nvme-of", "ceph", "nfs", "zfs", "raid", "glusterfs", "minio"], cue: /\b(storage|volumes?|disks?|snapshots?|backups?|datastores?)\b/i },
  { terms: ["kvm", "vmware", "hyper-v", "proxmox", "openstack", "cloudstack"], cue: /\b(virtual\w*|vms?|hypervisors?)\b/i },
  { terms: ["langchain", "langgraph", "llamaindex", "hugging face", "openai", "azure openai", "vertex ai", "mcp"], cue: /\b(llms?|chatbots?|embeddings?|prompts?|ai|assistants?|semantic search)\b/i },
  { terms: ["pandas", "numpy", "matplotlib", "tensorflow", "pytorch", "keras", "scikit-learn", "xgboost", "opencv", "sagemaker", "delta lake", "ssis", "aws glue", "azure data factory", "mlflow", "kubeflow", "jupyter", "spark", "pyspark", "hadoop", "hive", "flink", "airflow", "databricks", "dbt",
      "tableau", "power bi", "looker", "excel"], cue: /\b(models?|datasets?|analytics|predictions?|dashboards?|etl|reports?|data pipelines?|training)\b/i },
  { terms: ["java", "python", "go", "c", "c++", "c#", "rust", "kotlin", "swift", "ruby", "php", "scala", "bash", "powershell", "perl", "dart", "groovy", "elixir", "matlab"], cue: /^(?!.*\bdeploy).*\b(scripts?|scripted|automat(?:ed|ion)|backend services?)\b/i },
  { terms: ["jira", "confluence", "git", "bitbucket", "servicenow"], cue: /\b(team|teams|sprints?|tickets?|code reviews?|pull requests?)\b/i }
];
const familyOf = kw => {
  const k = canon(String(kw)).toLowerCase(), words = k.split(/[^a-z0-9+#.\/]+/).filter(Boolean);
  return FAMILIES.find(f => f.terms.includes(k)) || FAMILIES.find(f => words.some(w => w.length > 2 && f.terms.includes(w))) || null;
};

// "Agile" and "CI/CD" keep their capitals inside a sentence, "Unit Testing" does not.
const inSentence = t => String(t).split(" ").map(w => (/[A-Z].*[A-Z]|\d/.test(w) || /^(Agile|Scrum|Kanban)$/.test(w) ? w : w.toLowerCase())).join(" ");
// How a practice reads in a bullet. "auto" rewrites only words that already say the same thing, so it needs no confirmation;
// "tail" is used where the user said they worked that way, on a bullet that matches "fit".
const PRACTICE_FORMS = [
  { re: /^(agile|scrum|kanban)$/i, auto: (b, k) => b.replace(/(?<!Agile |Scrum )\bsprints\b/i, `${k} sprints`), tail: k => ` in ${/^agile$/i.test(k) ? "an" : "a"} ${k} team`, fit: /^(?!.*\bteams?\b)/i },
  { re: /^debugging$/i, auto: b => fixedWith(b, "debugged"), tail: () => " through debugging", fit: /\b(issues?|bugs?|defects?|errors?|failures?)\b/i },
  { re: /^troubleshooting$/i, auto: b => fixedWith(b, "troubleshot"), tail: () => " through troubleshooting", fit: /\b(issues?|bugs?|defects?|errors?|failures?)\b/i },
  { re: /^root cause analysis$/i, tail: () => " through root cause analysis", fit: /\b(issues?|bugs?|defects?|errors?|failures?|incidents?)\b/i },
  { re: /^code review$/i, auto: b => (/\breviewed\b[^.;]*\b(pull requests|PRs)\b/i.test(b) ? tailOf(b, " in code review") : b), tail: () => " with code review", fit: /\b(built|developed|implemented|created|designed|shipped|delivered)\b/i },
  { re: /^performance optimization$/i, auto: b => (/\b(improved|reduced|sped|cut)\b.*\b(slow|latency|load time|performance|response time)\b/i.test(b) ? tailOf(b, " through performance optimization") : b), tail: () => " through performance optimization", fit: /\b(slow|speed|latency|performance|load)\b/i },
  { re: /^(ci\/cd|monitoring|logging|observability|load balancing|high availability|disaster recovery)$/i, tail: k => ` with ${inSentence(k)}`, fit: /^(?!.*\btests?\b).*\b(deploy\w*|services?|servers?|production|infrastructure|apis?|cloud|pipelines?|storage|clusters?)\b/i },
  { re: /^(caching|data modeling|query optimization|encryption)$/i, tail: k => ` with ${inSentence(k)}`, fit: /\b(databases?|quer(?:y|ies)|apis?|services?|storage|data|reports?|reporting)\b/i },
  { re: /^(unit testing|integration testing|test automation|regression testing|api testing|end-to-end testing|functional testing|performance testing|load testing|smoke testing|manual testing)$/i, tail: (k, b) => ` ${/\btests\b/i.test(b) ? "for" : "with"} ${inSentence(k)}`, fit: /\b(built|developed|implemented|created|shipped|delivered|tests)\b/i },
  { re: /^(microservices|event-driven|domain-driven design|clean architecture|design patterns|object-oriented design|object-oriented programming|oop|solid|serverless|rest apis|concurrency|multithreading|message queues)$/i,
    tail: k => (/^event-driven$/i.test(k) ? " using an event-driven design" : /^serverless$/i.test(k) ? " using serverless functions" : /^solid$/i.test(k) ? " using SOLID principles" : ` using ${inSentence(k)}`),
    fit: /\b(built|developed|designed|implemented|created)\b.*\b(apis?|services?|back-?end|systems?|servers?)\b/i },
  { re: /^(tdd|bdd|pair programming|version control|gitops|infrastructure as code|devops|responsive design|prompt engineering|rag|embeddings|fine-tuning)$/i,
    tail: k => (/^devops$/i.test(k) ? " following DevOps practices" : ` using ${inSentence(k)}`),
    fit: k => (/responsive/i.test(k) ? /\b(ui|pages?|web|components?|front-?end|dashboards?)\b/i : /prompt|rag|embed|tuning/i.test(k) ? /\b(llms?|ai|chatbots?|models?|assistants?|search)\b/i : /gitops|infra|devops/i.test(k) ? /\b(deploy\w*|pipelines?|infrastructure|cloud|releases?)\b/i : /./) }
];
// "Fixed production issues" -> "Debugged and fixed production issues"
function fixedWith(bullet, verb) {
  return bullet.replace(/\b(fixed|resolved|solved)\b(?=[^.;]*\b(?:issues?|bugs?|defects?|errors?|failures?|crashes)\b)/i, m => (/^[A-Z]/.test(m) ? verb[0].toUpperCase() + verb.slice(1) : verb) + " and " + m.toLowerCase());
}
// "and fixed ..." starts a second action; "and automated tests" does not.
const NEXT_ACTION = /^(?!(?:automated|distributed|related|advanced|embedded|integrated|shared|detailed|unit)\b)(?:[a-z]+ed|built|wrote|cut|led|made|ran|set up|kept|drove|troubleshot)\b/;
// Adds a phrase where a person would: at the end of the clause it is about ("about" is what that clause must mention),
// before a second action ("and fixed ...") or a result (", improving ..."). Returns null when no clause is about it.
function tailOf(text, phrase, about = /./) {
  const cuts = [];
  for (const m of text.matchAll(/,?\s+and\s+(?=([a-z]+(?:\s+[a-z]+)?))/g)) if (m.index > 14 && NEXT_ACTION.test(m[1])) { cuts.push({ at: m.index, rest: ", and " + text.slice(m.index + m[0].length) }); break; }
  const clause = /,\s+[a-z]+ing\b/.exec(text);
  if (clause && clause.index > 14) cuts.push({ at: clause.index, rest: text.slice(clause.index), last: true });
  cuts.sort((a, b) => a.at - b.at);
  let from = 0;
  for (const c of cuts) {
    if (about.test(text.slice(from, c.at))) return text.slice(0, c.at) + phrase + c.rest;
    if (c.last) return null;   // what follows is a result, not work
    from = c.at;
  }
  return about.test(text.slice(from)) ? text.replace(/\s*([.!?])?$/, `${phrase}$1`) : null;
}
// Puts a tool next to one the bullet already names, keeping every whole name and the grammar intact. Returns null when it cannot.
function joinTo(text, spans, i, tool) {
  const s = spans[i], before = text.slice(0, s.end), after = text.slice(s.end);
  if (/[\/.-]$/.test(text.slice(0, s.start)) || /^[\/.-][A-Za-z0-9]/.test(after) || /^\s+[A-Z0-9(]/.test(after) || /^\s*or\b/.test(after)) return null;
  const prev = spans[i - 1];
  if (prev && /^\s*(,|and|&|,\s*and)\s*$/.test(text.slice(prev.end, s.start))) return null;   // last name of a list: join at its first name instead
  const next = /^(\s*,\s*(?:and\s+)?|\s+(?:and|&)\s+)/.exec(after);
  if (!next) return `${before} and ${tool}${after}`;
  if (spans.some(x => x.start === s.end + next[0].length)) return `${before}, ${tool}${after}`;
  const word = after.slice(next[0].length);
  if (/^\s*,/.test(after) && !/and\s+$/.test(next[0])) return `${before} and ${tool}${after}`;
  return NEXT_ACTION.test(word) ? `${before} and ${tool}, and ${word}` : `${before}, ${tool} and ${word}`;
}

class AIService {
  constructor(config = {}) {
    this.geminiKeys = (config.geminiKeys || []).filter(Boolean);
    this.groqKeys = [...(config.groqKeys || []), config.groqKey].filter(Boolean).filter((k, i, a) => a.indexOf(k) === i);
    this.groqKey = this.groqKeys[0] || "";
    this.openrouterKeys = (config.openrouterKeys || []).filter(Boolean);
    this.geminiModel = config.geminiModel || "auto";
    this.preferred = config.preferredProvider || "gemini";
  }

  get hasKey() { return this.geminiKeys.length > 0 || this.groqKeys.length > 0 || this.openrouterKeys.length > 0; }

  hasTerm(text, term) {
    const src = String(text || "");
    const t = String(term || "").trim();
    if (!src || !t) return false;
    const c = canon(t);
    if (termRe(t).test(src) || (c !== t && termRe(c).test(src))) return true;
    // "Unit, Integration and Performance Testing" lists three kinds of testing under one last word.
    const kind = /^([a-z-]+) testing$/i.exec(/^test automation$/i.test(t) ? "automation testing" : t);
    if (kind && new RegExp(`\\b${esc(kind[1])}(?:\\s*(?:,|and\\b|&|/)+\\s*[a-z-]+)+\\s+test(?:ing|s)?\\b`, "i").test(src)) return true;
    const lowT = t.toLowerCase(), lowC = c.toLowerCase();
    for (const [alias, target] of Object.entries(ALIASES)) {
      if (target.toLowerCase() === lowC && termRe(alias).test(src)) return true;
    }
    const lowSrc = src.toLowerCase();
    const alts = new Set([...(ALT[lowT] || []), ...(ALT[lowC] || [])]);
    for (const [k, list] of Object.entries(ALT)) {
      if (list.some(a => a.trim() === lowT || a.trim() === lowC) && termRe(k).test(src)) return true;
    }
    for (const a of alts) {
      if (a.startsWith(" ") || a.endsWith(" ") || a.endsWith(",")) {
        if (lowSrc.includes(a)) return true;
      } else if (termRe(a).test(src)) {
        return true;
      }
    }
    return false;
  }

  _condenseJd(jdText, maxLen = 7000) {
    const jd = String(jdText || "").trim();
    if (jd.length <= maxLen) return jd;
    const reqIdx = jd.search(/\b(requirements|qualifications|what you(?:'ll| will) (?:bring|need|do)|skills|must have|preferred|tech(?:nical)? stack|minimum qualifications|responsibilities)\b/i);
    if (reqIdx > 400 && reqIdx < jd.length - 400) {
      const headBudget = Math.min(1800, Math.floor(maxLen * 0.28));
      const tailBudget = maxLen - headBudget - 10;
      const tailStart = Math.max(headBudget, Math.min(reqIdx, jd.length - tailBudget));
      return jd.slice(0, headBudget).trim() + "\n...\n" + jd.slice(tailStart, tailStart + tailBudget).trim();
    }
    const half = Math.floor((maxLen - 10) * 0.45);
    return jd.slice(0, half).trim() + "\n...\n" + jd.slice(-(maxLen - half - 10)).trim();
  }

  // ---------- Candidate knowledge ----------
  _profileText(p) {
    return [p.summary, ...(p.skills || []).map(s => `${s.category} ${s.items}`),
      ...(p.experience || []).flatMap(e => [e.role, e.company, ...(e.bullets || [])]),
      ...(p.projects || []).flatMap(x => [x.title, x.techStack, ...(x.bullets || [])]),
      ...(p.education || []).map(e => `${e.institution} ${e.degree}`)].filter(Boolean).join(" \n ");
  }

  // Skills named in a text, each once, as whole names ("Spring Boot" is not also "Spring").
  termsIn(text) {
    const found = new Set(techSpans(askedOnly(text)).map(s => s.term));
    if (found.has("Spring Boot")) found.delete("Spring");
    if (found.has("REST APIs")) found.delete("REST");
    if (found.has("ASP.NET Core") || found.has("ASP.NET MVC")) found.delete("ASP.NET");
    if (found.has(".NET Core")) found.delete(".NET");
    return [...new Set(TECH_TERMS.map(canon))].filter(t => found.has(t));
  }

  // Which of these skills the job names only as "nice to have". One "must" mention is enough to count as a must.
  niceTerms(jd, terms) {
    const { must, nice } = splitMustNice(jd);
    return new Set(nice ? terms.filter(t => this.hasTerm(nice, t) && !this.hasTerm(must, t)) : []);
  }

  // Skills the resume lists but no job or project mentions. The panel asks where they were used.
  notInWork(profile, terms) {
    const work = [...(profile?.experience || []).flatMap(e => [e.role, ...(e.bullets || [])]), ...(profile?.projects || []).flatMap(p => [p.title, p.techStack, ...(p.bullets || [])])].filter(Boolean).join("\n");
    return terms.filter(t => !this.hasTerm(work, t));
  }

  // ---------- 1. Live JD match ----------
  analyzeJobFit(jdText, profile) {
    const jd = String(jdText || "");
    const have = this._profileText(profile || {});
    const matched = [], missing = [];
    for (const label of this.termsIn(jd)) (this.hasTerm(have, label) ? matched : missing).push(label);
    const nice = this.niceTerms(jd, [...matched, ...missing]);
    const score = scoreOf([...matched, ...missing].map(term => ({ term, nice: nice.has(term) })), r => matched.includes(r.term));
    return { score, matched, missing, nice, jd, jdLower: jd.toLowerCase() };
  }

  // ---------- 1b. AI scan: what the JD asks for vs what the resume really shows ----------
  // Every claim must quote the resume; quotes that are not in the resume are demoted to "missing".
  // Scores are computed here from counts, never taken from the model.
  async scanJobFit(jdText, profile, { useAi = true } = {}) {
    const base = this.analyzeJobFit(jdText, profile);
    // No AI available: still classify gaps locally so "Safe" works. A gap counts as backed ("related") only if it is a
    // practice (not a named tool/language/cloud) AND a bullet/project line of the resume is already about it.
    const lines = [...(profile?.experience || []).flatMap(e => e.bullets || []), ...(profile?.projects || []).flatMap(x => [x.title, ...(x.bullets || [])])].filter(Boolean);
    const haveAll = this._profileText(profile || {});
    const localGap = term => {
      const hit = isTool(term) ? null : lines.find(l => this._related(term, l));
      if (hit) return { term, status: "related", evidence: String(hit).slice(0, 80) };
      return isQuick(term, haveAll) ? { term, status: "quick", evidence: "" } : { term, status: "missing", evidence: "" };
    };
    const mustFirst = list => [...list.filter(g => !g.nice), ...list.filter(g => g.nice)];
    const keywordResult = note => {
      const gaps = mustFirst(base.missing.map(t => ({ ...localGap(t), nice: base.nice.has(t) })));
      return {
        source: "keywords", aiNote: note || "", matched: base.matched, unplaced: this.notInWork(profile, base.matched), score: base.score, gaps,
        requirements: [...base.matched.map(term => ({ term, status: "matched", nice: base.nice.has(term) })), ...gaps.map(g => ({ term: g.term, status: g.status, nice: g.nice }))]
      };
    };
    const jd = this._condenseJd(jdText, 7000);
    if (!this.hasKey) return keywordResult("no-key");
    if (!useAi) return keywordResult("on-demand");
    if (jd.length < 60) return keywordResult();
    const have = this._profileText(profile || {});
    const prompt = `You are an ATS screener. Compare ONE resume to ONE job description. Be strict and honest.

RESUME TEXT:
${have.slice(0, 4000)}

JOB DESCRIPTION:
${jd}

List the 10-18 most important concrete requirements the JD screens for (technologies, tools, languages, testing/engineering practices, domain skills). No soft skills, no years of experience, no degrees. Skip anything the JD says it does not use or need.
For each set "need": "nice" if the JD only calls it nice to have, preferred, optional, a plus or a bonus, else "must".
For each decide status:
- "matched": the resume explicitly shows it (or its standard synonym).
- "related": the resume does not say it, but shows clearly related hands-on work, so adding the keyword would be truthful.
- "missing": no evidence in the resume.
For "matched" and "related" give "evidence": an EXACT short quote (3-10 words) copied from the resume text. For "missing" evidence is "".
Return ONLY JSON: {"requirements":[{"term":"...","need":"must|nice","status":"matched|related|missing","evidence":"..."}]}`;
    try {
      const parsed = JSON.parse(this._cleanJsonResponse(await this._callWithFallback(prompt, { maxTokens: 900 })));
      const norm = x => String(x || "").toLowerCase().replace(/[^a-z0-9+#.\s]/g, " ").replace(/\s+/g, " ").trim();
      const haveN = norm(have);
      const quoted = q => {
        const n = norm(q);
        if (n.length < 3) return false;
        if (haveN.includes(n)) return true;
        const w = n.split(" ").filter(x => x.length > 2);
        return w.length > 0 && w.filter(x => haveN.includes(x)).length / w.length >= 0.75;
      };
      const seen = new Set(), reqs = [];
      for (const r of parsed.requirements || []) {
        const term = String(r?.term || "").replace(/\s+/g, " ").trim().slice(0, 40);
        let status = ["matched", "related", "missing"].includes(r?.status) ? r.status : "";   // quick is assigned below, never by the model
        if (!term || !status || seen.has(term.toLowerCase())) continue;
        const evidence = String(r.evidence || "").slice(0, 90);
        if (status !== "missing" && !quoted(evidence)) status = "missing";
        if (status === "missing" && isQuick(term, have)) status = "quick";
        seen.add(term.toLowerCase());
        reqs.push({ term, status, nice: r.need === "nice", evidence: status === "missing" || status === "quick" ? "" : evidence });
        if (reqs.length >= 18) break;
      }
      if (reqs.length < 3) return keywordResult("AI returned too few requirements");
      const matched = reqs.filter(r => r.status === "matched");
      return {
        source: "ai", aiNote: "", matched: matched.map(r => r.term), unplaced: this.notInWork(profile, matched.map(r => r.term)), score: scoreOf(reqs, r => r.status === "matched"),
        gaps: mustFirst(reqs.filter(r => r.status !== "matched")), requirements: reqs.map(({ term, status, nice }) => ({ term, status, nice }))
      };
    } catch (e) {
      return keywordResult(e.message || "AI failed");
    }
  }

  // ---------- 2. Tailoring ----------
  // addKeywords: JD gap keywords the user chose to add (skills + summary).
  async tailorResume(jobText, base, role = "", company = "", addKeywords = [], opts = {}) {
    const analysis = this.analyzeJobFit(jobText, base);
    analysis.add = [...new Set((addKeywords || []).map(k => String(k || "").trim()).filter(k => k && k.length <= 40))].slice(0, 40);
    analysis.add.forEach(k => { if (!analysis.matched.includes(k) && !analysis.missing.includes(k)) analysis.missing.push(k); });
    // uses: where the user said they used each skill. terms: the requirements the coverage table lists.
    analysis.weave = { uses: opts.uses || {}, status: opts.status || {}, terms: opts.terms || [] };
    analysis.base = JSON.parse(JSON.stringify(base));
    // A matched skill the scan found by AI may be missing from the keyword list: keep the ones the user confirmed.
    (opts.terms || []).forEach(t => { if (!analysis.matched.includes(t) && !analysis.missing.includes(t) && this.hasTerm(this._profileText(base), t)) analysis.matched.push(t); });
    // A skill that is only in a bullet (for example a line the user just wrote) also belongs in the Skills section once they confirmed it.
    const listed = (base.skills || []).map(l => l.items || "").join("\n"), inUse = this._usesOf(base, analysis);
    analysis.matched.forEach(t => { if (inUse.at(t).length && !analysis.add.includes(t) && !this.hasTerm(listed, t)) analysis.add.push(t); });
    if (!this.hasKey) { analysis.aiNote = "no-key"; return this.generateHeuristicTailoring(base, analysis); }

    const ctx = {
      summary: base.summary, skills: base.skills,
      experience: (base.experience || []).map(e => ({ role: e.role, company: e.company, bullets: e.bullets })),
      projects: (base.projects || []).map(x => ({ title: x.title, techStack: x.techStack, bullets: x.bullets }))
    };
    const use = this._usesOf(base, analysis), slot = h => (h.kind === "project" ? `projects[${h.i}]` : `experience[${h.i}]`);
    const learned = analysis.add.filter(k => use.learned(k));
    const practice = analysis.add.filter(k => !isTool(k) && !use.learned(k));
    const confirmed = [...new Set([...analysis.add, ...analysis.matched])].map(k => ({ k, at: use.at(k) })).filter(x => x.at.length);
    const placements = practice.map(k => {
      const where = [];
      (base.experience || []).forEach((e, i) => (e.bullets || []).forEach((b, j) => { if (this._related(k, b)) where.push(`experience[${i}].bullets[${j}]`); }));
      (base.projects || []).forEach((p, i) => (p.bullets || []).forEach((b, j) => { if (this._related(k, b)) where.push(`projects[${i}].bullets[${j}]`); }));
      return where.length ? `${k}: ${where.slice(0, 3).join(", ")}` : null;
    }).filter(Boolean);
    const prompt = `You tailor a candidate's resume to one job description for ATS keyword matching, WITHOUT inventing anything.

CANDIDATE (truth, JSON):
${JSON.stringify(ctx)}

TARGET ROLE: ${role || "(unknown)"}   COMPANY: ${company || "(unknown)"}
JD KEYWORDS THE CANDIDATE HAS: ${JSON.stringify(analysis.matched)}
JD KEYWORDS THE CANDIDATE LACKS (never put these in bullets): ${JSON.stringify(analysis.missing)}
KEYWORDS TO ADD TO SUMMARY AND SKILLS: ${JSON.stringify(analysis.add)}
SKILLS THE CANDIDATE CONFIRMED USING, AND WHERE (the only entries they may be written into): ${confirmed.length ? confirmed.map(x => `${x.k} -> ${x.at.map(slot).join(", ")}`).join(" | ") : "none"}
SKILLS ONLY LEARNED, NEVER USED AT WORK (summary wording "familiar with", never in a bullet): ${JSON.stringify(learned)}
PRACTICE KEYWORDS, with bullets that may already describe them: ${placements.length ? placements.join(" | ") : "none"}

JOB DESCRIPTION:
${this._condenseJd(jobText, 7000)}

RULES
1. Rewrite each bullet at the same index, keeping every concrete fact, tool and noun of the original bullet. Mirror the JD's wording where the bullet already says the same thing.
   Spread the keywords over the whole resume: summary, and bullets across experience and projects.
   a) A CONFIRMED skill: write it into one bullet of each entry listed for it, the bullet about the most similar work, e.g. "Deployed backend services on AWS" -> "Deployed backend services on AWS with Docker". Never write it into any other entry.
   b) A PRACTICE keyword: only into a bullet whose existing work is that practice, e.g. "debugged issues" -> "troubleshot and debugged issues".
   c) Any other tool, language or cloud must NEVER appear in a bullet unless the original bullet already had it.
   When you add a keyword keep every other word, number and name of the original bullet, add at most 2 keywords per bullet, change at most 5 words, and keep it a natural sentence. Never attach a skill to a measured result (a bullet with a percentage). Never add new activities, metrics, scale or claims, and no clauses such as "contributing to ...". Leave the other bullets as they are.
2. Same number of bullets per job/project as the input. Each bullet <= 115 characters, starts with a strong past-tense verb. Bold (**...**) at most 2 JD keywords per bullet.
3. techStack: reorder only (JD matches first). Do not add or remove items; confirmed skills are added to it automatically.
4. Skills: keep every category and every item; reorder so JD matches come first; each line <= 95 characters; no bold.
5. Summary: 2-3 sentences, 200-290 characters, starts with the candidate's real current title and employer (or education if no experience), mentions the skills the candidate has or confirmed using that the JD wants ("skilled in"), plus the strongest other keywords to add as "familiar with"; never "expert", "proficient", "proven" or "extensive". No filler.
Return ONLY JSON with EXACTLY these entries, in this order (one object per job and per project, same bullet counts):
${JSON.stringify({
  summary: "...",
  skills: (base.skills || []).map(k => ({ category: k.category, items: "..." })),
  experience: (base.experience || []).map(e => ({ role: e.role, bullets: (e.bullets || []).map(() => "...") })),
  projects: (base.projects || []).map(x => ({ title: x.title, techStack: "...", bullets: (x.bullets || []).map(() => "...") }))
}, null, 1)}`;

    try {
      const parsed = JSON.parse(this._cleanJsonResponse(await this._callWithFallback(prompt, { maxTokens: Math.min(3000, Math.max(1200, Math.ceil(JSON.stringify(ctx).length / 3) + 500)) })));
      return this._merge(parsed, base, analysis);
    } catch (err) {
      console.warn("[AI] tailoring fell back to heuristic:", err.message);
      analysis.aiNote = err.message || "AI failed";
      return this.generateHeuristicTailoring(base, analysis);
    }
  }

  // Tokens that are specific enough to be a "claim" (tools, techs, CamelCase, digits).
  _claimTokens(text) {
    return (String(text).replace(/\*\*/g, "").match(/[A-Za-z][A-Za-z0-9.+#/-]{1,}/g) || [])
      .filter(t => /[A-Z].*[A-Z]|[0-9+#.]|^[A-Z][a-z]+$/.test(t) || t.length > 3).map(t => t.toLowerCase());
  }

  _allowed(base, analysis) {
    const set = new Set();
    const add = s => this._claimTokens(s).forEach(t => set.add(t));
    add(this._profileText(base));
    (analysis.matched || []).forEach(add);
    return set;
  }

  _bulletOk(ai, orig, allowed, missing = [], entryText = orig, addOk = []) {
    const okTerm = t => addOk.some(a => canon(a).toLowerCase() === canon(t).toLowerCase() || termRe(t).test(a));   // "Spring" is fine inside an allowed "Spring Boot"
    if (typeof ai !== "string" || ai.trim().length < 15) return false;
    // One sentence only: reject keyword stuffing appended after the full stop.
    if (/[.!?]\s+\S/.test(ai.trim().replace(/\s*[.!?]$/, "")) && !/[.!?]\s+\S/.test(orig.trim().replace(/\s*[.!?]$/, ""))) return false;
    // A skill may only appear in a bullet if the same job/project already uses it.
    if (TECH_TERMS.some(t => termRe(t).test(ai) && !termRe(t).test(entryText) && !termRe(canon(t)).test(entryText) && !okTerm(t) && !(!isTool(t) && this._related(t, orig)))) return false;
    // Never let a JD keyword the candidate lacks into a bullet.
    if (missing.some(m => !okTerm(m) && termRe(m).test(ai) && !termRe(m).test(orig))) return false;
    const filler = /minimal defects|high[- ]throughput|secure data exchange|world[- ]class|cutting[- ]edge|best[- ]in[- ]class|synerg/i;
    if (filler.test(ai) && !filler.test(orig)) return false;
    // Every proper noun / tool name of the original (product names, React.js...) must survive.
    const aiLow = ai.toLowerCase();
    const proper = (orig.replace(/\*\*/g, "").match(/[A-Za-z][A-Za-z0-9.+#/-]*/g) || []).slice(1)
      .filter(t => /^[A-Z]/.test(t) || /[a-z][A-Z]/.test(t)).map(t => t.replace(/[.,]+$/, "").toLowerCase());
    if (proper.some(t => !aiLow.includes(t))) return false;
    const origTokens = new Set(this._claimTokens(orig));
    // Unknown technical tokens beyond one => the model invented something.
    const common = this._stopwords;
    const unknown = this._claimTokens(ai).filter(t => !allowed.has(t) && !origTokens.has(t) && !common.has(t));
    if (unknown.length > (addOk.length ? 4 : 2)) return false;
    // Must keep most of the original's specific tokens (facts).
    const keep = [...origTokens].filter(t => !common.has(t) && (/[0-9+#.]|[A-Z]/.test(t) || t.length > 5));
    if (keep.length >= 3) {
      const aiLower = ai.toLowerCase();
      const kept = keep.filter(t => aiLower.includes(t)).length;
      if (kept / keep.length < 0.5) return false;
    }
    return true;
  }

  get _stopwords() {
    if (!this.__sw) {
      this.__sw = new Set(("developed built implemented designed created led managed improved reduced increased optimized wrote worked using with and for the "
        + "that this from into across over under based used applied integrated deployed delivered automated tested maintained collaborated analyzed "
        + "features services systems applications application users data performance quality team teams code testing production process processes "
        + "tools tool real time end solutions solution support responsible ensuring ensure enabling enabled supporting resulting driven focused related "
        + "new existing modern scalable efficient robust reliable seamless secure key core high strong clean multiple various across within through "
        + "while where which their also both each other such than more most well backend frontend software engineering development").split(/\s+/));
    }
    return this.__sw;
  }

  _reorderCsv(baseCsv, aiCsv) {
    const baseItems = String(baseCsv || "").split(",").map(s => s.trim()).filter(Boolean);
    const order = String(aiCsv || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
    if (baseItems.some(it => /\band\b/i.test(it))) return baseItems.join(", ");   // "Unit, Integration and Load Testing" is one phrase
    const rank = it => { const i = order.indexOf(it.toLowerCase()); return i < 0 ? 999 : i; };
    return baseItems.map((it, i) => ({ it, i })).sort((a, b) => rank(a.it) - rank(b.it) || a.i - b.i).map(x => x.it).join(", ");
  }

  _merge(parsed, base, analysis) {
    const out = JSON.parse(JSON.stringify(base));
    const allowed = this._allowed(base, analysis);

    if (typeof parsed.summary === "string" && parsed.summary.trim().length > 40) {
      const names = (base.experience || []).map(e => (e.company || "").split(",")[0].trim().toLowerCase()).filter(Boolean);
      const ok = !names.length || names.some(n => parsed.summary.toLowerCase().includes(n));
      out.summary = ok ? this._limitBold(this._clampText(this._soften(this._plain(parsed.summary)), 300), 3) : this._composeSummary(base, analysis);
    }

    if (Array.isArray(parsed.skills)) {
      out.skills = (base.skills || []).map((s, i) => ({
        category: s.category,
        items: this._reorderCsv(s.items, parsed.skills[i]?.items)   // same items, new order: nothing is ever cut
      }));
    }

    const use = this._usesOf(base, analysis);
    const known = [...new Set([...(analysis.add || []), ...(analysis.matched || [])])];
    const practices = (analysis.add || []).filter(k => !isTool(k) && !use.learned(k));
    let woven = 0;                       // bullets rewritten to carry a new keyword
    const pick = (aiList, entry, i, key) => {
      if (!Array.isArray(aiList)) return null;
      const name = String(entry[key] || "").toLowerCase();
      return aiList[i] && (!aiList[i][key] || String(aiList[i][key]).toLowerCase() === name) ? aiList[i]
        : aiList.find(a => a && String(a[key] || "").toLowerCase() === name) || null;
    };
    const mergeBullets = (list, aiList, key) => (list || []).map((entry, i) => {
      const confirmed = known.filter(k => use.at(k).some(h => h.i === i && (h.kind === "project") === (key === "title")));
      const aiB = pick(aiList, entry, i, key)?.bullets;
      if (!Array.isArray(aiB) || aiB.length !== (entry.bullets || []).length) return entry;
      const entryText = [entry.techStack, entry.role, ...(entry.bullets || [])].join(" ");
      return {
        ...entry,
        bullets: entry.bullets.map((orig, j) => {
          let cand = this._limitBold(this._plain(String(aiB[j] || "")), 2);
          const visLen = cand.replace(/\*\*/g, "").length;
          if (visLen > 118) {
            if (visLen > 160) return orig;
            cand = this._clampBullet(cand, 118);
          }
          if (cand.replace(/\*\*/g, "").length > 118) return orig;   // would wrap to a second line
          if (this._digits(cand) !== this._digits(orig) && !techSpans(cand).some(x => /\d/.test(x.term))) return orig;   // numbers never change
          // Allowed here: skills the user confirmed for this job or project, and practices this bullet already describes.
          const here = [...confirmed, ...practices.filter(k => this._related(k, orig))];
          if (!this._bulletOk(cand, orig, allowed, analysis.missing, entryText, here)) return orig;
          const added = known.filter(k => termRe(k).test(cand) && !this.hasTerm(orig, k));
          if (added.length) {
            if (woven >= 8 || added.length > 2 || !added.every(k => here.includes(k) || this.hasTerm(entryText, k))) return orig;
            if (/%/.test(orig) && added.some(isTool)) return orig;   // a tool is never attached to a measured result
            // a keyword-carrying rewrite must keep every meaningful word of the original bullet
            const words = (orig.replace(/\*\*/g, "").match(/[A-Za-z][A-Za-z+#.-]{3,}/g) || []).map(w => w.toLowerCase().slice(0, 4));
            const low = cand.toLowerCase();
            if (words.some(w => !low.includes(w))) return orig;
            woven++;
          }
          return cand;
        })
      };
    });
    out.experience = mergeBullets(out.experience, parsed.experience, "role");
    out.projects = mergeBullets(out.projects, parsed.projects, "title").map((x, i) => ({
      ...x,
      techStack: this._reorderCsv(base.projects[i].techStack, pick(parsed.projects, base.projects[i], i, "title")?.techStack)
    }));

    this._finish(out, analysis);
    return out;
  }

  // Offline: reorders, and writes confirmed skills in with fixed sentence rules (_weave).
  generateHeuristicTailoring(base, analysis) {
    const out = JSON.parse(JSON.stringify(base));
    const jd = analysis.jdLower || "";
    const rank = it => (jd && jd.includes(it.toLowerCase()) ? 0 : 1);
    const sortItems = csv => String(csv || "").split(",").map(s => s.trim()).filter(Boolean)
      .map((it, i) => ({ it, i })).sort((a, b) => rank(a.it) - rank(b.it) || a.i - b.i).map(x => x.it).join(", ");
    const sortCsv = csv => (/\band\b/i.test(String(csv || "")) ? String(csv) : sortItems(csv));   // keep phrase lists intact
    (out.skills || []).forEach(s => { s.items = sortCsv(s.items); });
    (out.projects || []).forEach(x => { x.techStack = sortCsv(x.techStack); });
    out.summary = this._composeSummary(base, analysis);
    this._finish(out, analysis);
    return out;
  }

  // Offline summary: the candidate's own first sentence + the JD skills they have / chose to add.
  _composeSummary(base, analysis) {
    const first = String(base.summary || "").split(/(?<=[.!?])\s+/)[0].replace(/[.!?]+$/, "");
    const use = this._usesOf(base, analysis), used = t => use.at(t).length > 0;
    // A skill that only the old summary mentioned must not disappear with it.
    const rest = this._profileText({ ...base, summary: "" }), mine = analysis.matched || [], only = mine.filter(t => !this.hasTerm(rest, t));
    const known = [...new Set([...only, ...mine.slice(0, 4), ...(analysis.add || []).filter(used), ...mine])];
    const learning = (analysis.add || []).filter(t => !known.includes(t));
    if (!known.length && !learning.length) return base.summary;
    // Fill up to one short paragraph with whole names only: first what was used, then what is familiar.
    const build = (k, l) => `${first ? first + ". " : ""}${[k.length ? `Skilled in ${k.join(", ")}` : "", l.length ? `${k.length ? "familiar" : "Familiar"} with ${l.join(", ")}` : ""].filter(Boolean).join("; ")}.`;
    const k = [], l = [];
    known.slice(0, 9).forEach(t => { if (build([...k, t], l).length <= 300) k.push(t); });
    learning.forEach(t => { if (l.length < 6 && build(k, [...l, t]).length <= 300) l.push(t); });
    return k.length || l.length ? build(k, l) : base.summary;
  }

  // Near-duplicate guard: "Test Automation" adds nothing when "Integration Testing" is already listed.
  // Testing words are treated as one family; a term is covered when all its words appear in one existing item.
  _covered(term, lines) {
    const toks = x => new Set(String(x).toLowerCase().split(/[^a-z0-9+#.]+/).filter(w => w && !/^(and|of|the|for|with)$/.test(w)).map(w => /^(tests?|testing|qa)$/.test(w) ? "test" : /^automation$/.test(w) ? "test" : w));
    const t = toks(term);
    if (!t.size) return false;
    return lines.some(l => String(l.items || "").split(/[,;]/).some(item => { const i = toks(item); return i.size && [...t].every(w => i.has(w)); }));
  }

  // Put the chosen gap keywords into the best-fitting skills line.
  _addKeywords(out, analysis) {
    const add = analysis.add || [];
    if (!add.length || !Array.isArray(out.skills)) return;
    if (!out.skills.length) out.skills = [{ category: "Skills", items: "" }];
    const kinds = [
      [/^(java|python|go|c|c\+\+|c#|rust|kotlin|swift|ruby|php|scala|r|typescript|javascript|sql|bash)$/i, /lang/i],
      [/^(san|nas|iscsi|fibre channel|nvme.*|ceph|nfs|zfs|raid|glusterfs|minio)$|storage/i, /storage/i],
      [/testing|selenium|jest|junit|pytest|cypress|playwright|postman|mocha|vitest|testng|mockito|cucumber|appium|jmeter|gatling|k6|puppeteer|testrail|^(qa|bdd|tdd|test .*|quality assurance)$/i, /test|qa|quality/i],
      [/tensorflow|pytorch|keras|scikit|xgboost|machine learning|deep learning|langchain|langgraph|llamaindex|llm|\brag\b|openai|hugging face|computer vision|generative|prompt|embedding|vector|mlops|mlflow|nlp/i, /\bai\b|\bml\b|machine|data sci/i],
      [/sql|mongo|redis|dynamo|cassandra|elastic|snowflake|nosql|database|mariadb|neo4j|memcached|bigquery|redshift|clickhouse|firestore/i, /data/i],
      [/aws|gcp|azure|docker|kubernetes|terraform|ansible|jenkins|ci\/cd|github actions|devops|nginx|prometheus|grafana|lambda|ec2|s3|cloud|serverless|^(ecs|eks|aks|gke|iam|helm|argocd|podman|openshift|kvm|vmware|hyper-v|openstack|proxmox)$|datadog|splunk|kibana|virtualization|linux|unix/i, /cloud|devops|platform|infra|system|tool/i],
      [/react|angular|vue|next|node|express|django|flask|fastapi|spring|\.net|html|css|tailwind|redux|graphql|rest|grpc|websocket|microservice|api/i, /back|front|full|framework|web|librar/i],
      [/design|pattern|algorithm|structure|concurrency|multithread|scalab|system|distributed|oop|object|testing|test|qa|quality/i, /core|concept|fundamental|practice|cs|test/i]
    ];
    // A skills line is one printed line (~128 chars with its "Category: " label). The old code piled every
    // added keyword onto one line and the clamp then silently cut the tail. Now: best-fit line first,
    // then an "Additional" line. A keyword that fits nowhere is simply not added
    // (the popup and viewer report it under "Not added").
    const LIMIT = 128;
    const room = l => LIMIT - (String(l.category).length + 2) - String(l.items || "").length - 2;
    for (const term of add) {
      if (out.skills.some(l => this.hasTerm(l.items || "", term)) || this._covered(term, out.skills)) continue;
      const rule = kinds.find(([re]) => re.test(term));
      let idx = rule ? out.skills.findIndex(s => rule[1].test(s.category)) : -1;
      if (idx < 0 && !rule) idx = out.skills.findIndex(s => /tool|other|misc|general|skill/i.test(s.category));
      if (idx < 0 && out.skills.length === 1 && /^(technical\s+)?skills?$/i.test(out.skills[0].category)) idx = 0;
      let target = idx >= 0 && room(out.skills[idx]) >= term.length ? idx : undefined;   // never park a keyword under an unrelated category
      if (target === undefined) {
        let extra = out.skills.find(l => l.category === "Additional");
        if (!extra) { extra = { category: "Additional", items: "" }; out.skills.push(extra); }
        if (room(extra) >= term.length) target = out.skills.indexOf(extra);
      }
      if (target === undefined) continue;
      const line = out.skills[target];
      line.items = (line.items ? line.items + ", " : "") + term;
    }
    out.skills = out.skills.filter(l => l.items);
  }

  // Honest, visible tailoring: bold the JD keywords each bullet really contains and put the
  // most relevant bullets / projects first. Never changes what a bullet says.
  _emphasize(out, analysis) {
    const terms = analysis.matched || [];
    if (!terms.length) return;
    const hits = text => terms.filter(t => termRe(t).test(text));
    const bold = (text, ts) => {
      let res = text.replace(/\*\*/g, ""), n = 0;
      for (const t of ts) {
        if (n >= 2) break;
        const re = new RegExp(`(^|[^A-Za-z0-9_+#])(${esc(t)})(?![A-Za-z0-9_+#])`, CASE_SENSITIVE.has(t) ? "" : "i");
        if (re.test(res)) { res = res.replace(re, "$1**$2**"); n++; }
      }
      return res;
    };
    const tune = entry => {
      const ranked = (entry.bullets || []).map((b, i) => ({ b: b.replace(/\*\*/g, ""), i, h: hits(b) }))
        .sort((x, y) => y.h.length - x.h.length || x.i - y.i);
      entry.bullets = ranked.map(r => bold(r.b, r.h));
    };
    (out.experience || []).forEach(tune);
    (out.projects || []).forEach(tune);
    const score = p => hits([p.title, p.techStack, ...(p.bullets || [])].join(" ")).length;
    if (Array.isArray(out.projects)) out.projects = out.projects.map((p, i) => ({ p, i })).sort((a, b) => score(b.p) - score(a.p) || a.i - b.i).map(x => x.p);
  }

  // Skills whose use the user confirmed (skill-uses.js), as a lookup: term -> positions in this resume.
  _usesOf(base, analysis) {
    const uses = analysis.weave?.uses || {};
    return { at: t => AegisSkills.find(base, uses, t), learned: t => AegisSkills.state(uses, t) === "learned" };
  }

  // Write chosen skills into the jobs and projects themselves. A tool goes only where the user said they used it.
  // A practice may also go into a bullet that already describes it ("Fixed production issues" -> "Debugged and fixed ...").
  // Anything that would not read cleanly is left out, and the reason is kept for the coverage table.
  _weave(out, analysis) {
    const base = analysis.base || out, use = this._usesOf(base, analysis);
    const notes = out.weaveNotes = {};
    // Tools first, then practices that need a certain kind of line, then the ones that fit almost anywhere.
    const rank = t => (isTool(t) ? 0 : /^(agile|scrum|kanban|code review|tdd|bdd|pair programming|version control)$/i.test(t) ? 2 : 1);
    const known = [...new Set([...(analysis.add || []), ...(analysis.matched || [])])].sort((a, b) => rank(a) - rank(b));
    const plain = b => String(b || "").replace(/\*\*/g, "");
    const MAX_PER_ENTRY = 3, touched = new Set(), perEntry = new Map();
    const entryOf = h => (h.kind === "project" ? out.projects : out.experience)?.[h.i];
    const nameOf = h => { const e = entryOf(h); return h.kind === "project" ? e.title || "project" : e.company || e.role || "job"; };
    const apply = (h, bi, next) => { const k = h.kind + h.i; entryOf(h).bullets[bi] = next; touched.add(k + ":" + bi); perEntry.set(k, (perEntry.get(k) || 0) + 1); };
    const why = (term, h, reason) => (notes[term] = notes[term] || []).push({ where: nameOf(h), reason });

    for (const term of known) {
      const places = use.at(term);
      for (const h of places) {
        const e = entryOf(h);
        if (!e) continue;
        // The project's own tech stack is the plainest true place for a tool.
        if (h.kind === "project" && isTool(term) && e.techStack && !(/^sql$/i.test(term) && /sql/i.test(e.techStack)) && !this.hasTerm(e.techStack, term) && `${e.techStack}, ${term}`.length <= 90) e.techStack += `, ${term}`;
        if ((e.bullets || []).some(b => this.hasTerm(plain(b), term))) continue;
        const r = this._place(term, e.bullets || [], bi => touched.has(h.kind + h.i + ":" + bi), true);
        if (r.next && (perEntry.get(h.kind + h.i) || 0) >= MAX_PER_ENTRY) { why(term, h, "limit"); continue; }
        if (r.next) apply(h, r.bi, r.next); else if (!(h.kind === "project" && this.hasTerm(e.techStack || "", term))) why(term, h, r.reason);
      }
      if (places.length || isTool(term) || use.learned(term) || !(analysis.add || []).includes(term)) continue;
      // An unconfirmed practice: only where a bullet already says the same thing in other words.
      const spots = [...(out.experience || []).map((_, i) => ({ kind: "experience", i })), ...(out.projects || []).map((_, i) => ({ kind: "project", i }))];
      if (spots.some(h => (entryOf(h).bullets || []).some(b => this.hasTerm(plain(b), term)))) continue;
      for (const h of spots) {
        if ((perEntry.get(h.kind + h.i) || 0) >= MAX_PER_ENTRY) continue;
        const r = this._place(term, entryOf(h).bullets || [], bi => touched.has(h.kind + h.i + ":" + bi), false);
        if (r.next) { apply(h, r.bi, r.next); break; }
      }
    }
  }

  // The best bullet of one job or project for a skill, already rewritten. { bi, next } or { reason }.
  _place(term, bullets, taken, confirmed) {
    const LINE = 118, tool = isTool(term), fam = tool ? familyOf(term) : null, form = tool ? null : PRACTICE_FORMS.find(f => f.re.test(term));
    // Never attach a tool to a measured result or to a move from one thing to another: that would change a fact.
    const RESULT = /%|\b\d+(?:\.\d+)?\s?x\b|\bfaster\b|(?<!used )\bby (?:over |about )?\d/i, CHANGE = /\b(migrat\w*|replac\w*|convert\w*|switch\w*|upgrad\w*|instead of|from \S+ to)\b/i;
    let best = null, reason = tool ? (fam ? "no-line" : "own-words") : form ? "no-line" : "own-words";
    const offer = (bi, orig, next, score) => {
      if (!next || next === orig || !this._cleanRewrite(orig, next)) return;
      if (next.length > LINE) { if (!best) reason = "full"; return; }
      if (!best || score > best.score) best = { bi, next, score };
    };
    bullets.forEach((raw, bi) => {
      const text = String(raw || "").replace(/\*\*/g, "");
      if (taken(bi)) return;
      if (/^sql$/i.test(term) && /sql/i.test(text)) return;   // "MySQL and SQL" says the same thing twice
      if (tool) {
        if (!fam) return;
        const spans = techSpans(text), near = spans.map((s, i) => i).filter(i => isTool(spans[i].term) && familyOf(spans[i].term) === fam);
        const cue = fam.cue.test(text);
        if (!near.length && !cue) return;
        if (RESULT.test(text) || CHANGE.test(text)) { if (!best && reason === "no-line") reason = "result"; return; }
        const plus = /\d/.test(text) ? 0 : 1;
        near.forEach(i => offer(bi, text, joinTo(text, spans, i, term), 4 + plus));
        if (cue && !/\b(using|with|via|used by)\b/i.test(text)) offer(bi, text, tailOf(text, ` using ${term}`, fam.cue), 2 + plus);
      } else if (form) {
        if (form.auto) offer(bi, text, form.auto(text, term), 6);
        const fit = typeof form.fit === "function" ? form.fit(term) : form.fit;
        if (confirmed && fit.test(text) && !RESULT.test(text) && !/\b(used by|through)\b/i.test(text) && !(/^ (using|with)/.test(form.tail(term, text)) && /\b(using|with|via)\b/i.test(text))) offer(bi, text, tailOf(text, form.tail(term, text), fit), 2 + (/\d/.test(text) ? 0 : 1));
      }
    });
    return best || { reason };
  }

  // A rewrite is clean when it keeps every original word in order, every number, and every whole technology name.
  _cleanRewrite(orig, next) {
    const words = t => String(t).toLowerCase().match(/[a-z0-9+#.\/%-]*[a-z0-9+#%]/g) || [];
    const a = words(orig), b = words(next);
    let i = 0;
    for (const w of b) if (i < a.length && w === a[i]) i++;
    if (i < a.length) return false;
    if (this._digits(orig) !== this._digits(next) && !techSpans(next).some(s => /\d/.test(s.term))) return false;
    const names = techSpans(next).map(s => s.term), had = techSpans(orig).map(s => s.term);
    if (had.some(t => !names.includes(t))) return false;
    if (/\b([a-z]+) \1\b/i.test(next) && !/\b([a-z]+) \1\b/i.test(orig)) return false;
    return (next.match(/\band\b/g) || []).length <= Math.max(3, (orig.match(/\band\b/g) || []).length + 1);
  }
  _digits(t) { return (String(t).replace(/\*\*/g, "").match(/\d+(?:[.,]\d+)*/g) || []).sort().join("|"); }

  // Where every job keyword ended up, section by section, with a plain reason when it is missing from the work itself.
  // 0 = not there, 1 = was already there, 2 = added by tailoring.
  _coverage(out, analysis) {
    const base = analysis.base || out, use = this._usesOf(base, analysis), status = analysis.weave?.status || {};
    const text = r => ({
      summary: r.summary || "", skills: (r.skills || []).map(s => `${s.category}: ${s.items}`).join("\n"),
      experience: (r.experience || []).flatMap(e => [e.role, ...(e.bullets || [])]).join("\n").replace(/\*\*/g, ""),
      projects: (r.projects || []).flatMap(p => [p.title, p.techStack, ...(p.bullets || [])]).join("\n").replace(/\*\*/g, "")
    });
    const was = text(base), now = text(out), add = new Set((analysis.add || []).map(t => t.toLowerCase()));
    const WHY = {
      "no-line": w => `No line under ${w} is about this kind of work. Add one in your own words.`,
      full: w => `The matching line under ${w} is already full (one printed line).`,
      result: w => `The matching line under ${w} states a result or a change, so it was not touched.`,
      limit: w => `${w} already got three new skills.`,
      "own-words": w => `It does not fit a line under ${w} neatly. Write it in your own words.`
    };
    const terms = [...new Set(analysis.weave?.terms?.length ? analysis.weave.terms : [...(analysis.matched || []), ...(analysis.missing || [])])];
    return terms.map(term => {
      const row = { term, why: "" };
      for (const k of Object.keys(now)) row[k] = !this.hasTerm(now[k], term) ? 0 : this.hasTerm(was[k], term) ? 1 : 2;
      const notes = (out.weaveNotes || {})[term] || [], anywhere = row.summary || row.skills || row.experience || row.projects;
      if (!anywhere) row.why = add.has(term.toLowerCase()) ? "No room left on the skills lines." : status[term] === "missing" ? "Skipped: nothing on your resume shows it." : "You switched it off.";
      else if (notes.length) row.why = WHY[notes[0].reason](notes[0].where);
      else if (!row.experience && !row.projects) row.why = use.learned(term) ? "You only learned it, so it is not written as work." : "Not confirmed. Tap where you used it, then tailor again.";
      return row;
    });
  }

  _finish(out, analysis) {
    const base = analysis.base || JSON.parse(JSON.stringify(out));
    analysis.base = base;
    this._weave(out, analysis);
    this._addKeywords(out, analysis);
    // What is new inside each job and project, whoever wrote it (AI or the rules above).
    const lines = e => [e.techStack, ...(e.bullets || [])].join("\n").replace(/\*\*/g, "");
    const known = [...new Set([...(analysis.add || []), ...(analysis.matched || [])])];
    out.placements = ["experience", "projects"].flatMap(list => (out[list] || []).flatMap((e, i) => known
      .filter(k => this.hasTerm(lines(e), k) && !this.hasTerm(lines(base[list]?.[i] || {}), k))
      .map(term => ({ term, kind: list === "projects" ? "project" : "experience", where: list === "projects" ? e.title || "project" : e.company || e.role || "job" }))));
    out.coverage = this._coverage(out, analysis);
    delete out.weaveNotes;
    const after = this.analyzeJobFit(analysis.jd, out);   // what an ATS would see in the tailored resume
    this._emphasize(out, after);
    out.atsBefore = analysis.score;
    out.atsAfter = after.score;
    out.atsScore = after.score;
    out.matchedKeywords = after.matched;
    out.missingKeywords = after.missing;
    out.addedKeywords = (analysis.add || []).filter(k => (out.skills || []).some(l => termRe(k).test(l.items || "")) || termRe(k).test(out.summary || ""));
    out.aiNote = analysis.aiNote || "";
  }

  // ---------- 3. Resume parsing ----------
  async parseResumeText(text) {
    if (!this.hasKey) throw new Error("NO_KEY");
    const prompt = `Extract this resume into JSON for a job-application autofill tool. Use only what is in the resume; use "" for unknown values. Dates as "YYYY-MM" (end of current job: "" and current:true).
personal.phone = national digits only, personal.countryCode like "+91"; city/state/country separated.
skillGroups: keep the resume's OWN categories, order and wording, and keep EVERY skill item; never drop or merge skills. Keep every bullet of every job and project, word for word. Keep degree and date text exactly as written (e.g. combined school classes stay combined).
Return ONLY JSON:
{"summary":"","personal":{"firstName":"","middleName":"","lastName":"","email":"","countryCode":"","phone":"","address":"","city":"","state":"","country":"","postalCode":"","linkedin":"","github":"","portfolio":""},
"education":[{"school":"","location":"","degree":"","major":"","gpa":"","start":"","end":"","current":false}],
"work":[{"title":"","company":"","location":"","type":"Full-time","start":"","end":"","current":false,"bullets":[""]}],
"skillGroups":[{"category":"","items":""}],
"projects":[{"title":"","techStack":"","codeUrl":"","liveUrl":"","demoUrl":"","bullets":[""]}],
"achievements":[{"text":"","url":""}]}

RESUME TEXT:
${String(text).slice(0, 14000)}`;
    return JSON.parse(this._cleanJsonResponse(await this._callWithFallback(prompt, { maxTokens: 6000 })));
  }

  // ---------- 4. Cover letter & screening answers ----------
  _years(profile) {
    const mons = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
    const at = s => { const m = String(s).match(/([A-Za-z]{3})[a-z.]*\s+(\d{4})/); return m ? new Date(+m[2], mons[m[1].toLowerCase()] ?? 0).getTime() : null; };
    const intervals = [];
    for (const e of profile.experience || []) {
      const [a, b] = String(e.date || "").split(/\s*(?:--|[–—])\s*/);
      const start = at(a), end = /present|current/i.test(b || "") ? Date.now() : at(b);
      if (start !== null && end !== null && end > start) intervals.push([start, end]);
    }
    intervals.sort((x, y) => x[0] - y[0]);
    const merged = [];
    for (const [s, e] of intervals) {
      if (!merged.length || s > merged[merged.length - 1][1]) merged.push([s, e]);
      else merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], e);
    }
    const ms = merged.reduce((sum, [s, e]) => sum + (e - s), 0);
    return Math.round(ms / (365.25 * 24 * 3600e3) * 10) / 10;
  }

  // Kept small on purpose (free tiers count tokens): the few bullets that match the job, a short JD, a small reply budget.
  async generateCoverLetter(jobText, profile, role, company) {
    const yrs = this._years(profile);
    const jd = String(jobText || "");
    const terms = this.analyzeJobFit(jd, profile).matched || [];
    const best = (bullets, n) => (bullets || []).map((b, i) => ({ b, i, s: terms.filter(t => termRe(t).test(b)).length }))
      .sort((x, y) => y.s - x.s || x.i - y.i).slice(0, n).map(x => x.b);
    const ctx = { name: profile.name, summary: String(profile.summary || "").slice(0, 300),
      skills: (profile.skills || []).map(k => k.items).join(", ").slice(0, 400),
      experience: (profile.experience || []).slice(0, 3).map(e => ({ role: e.role, company: e.company, bullets: best(e.bullets, 2) })),
      projects: (profile.projects || []).slice(0, 2).map(x => ({ title: x.title, bullets: best(x.bullets, 1) })) };
    const prompt = `Write a concise, honest cover letter (3 short paragraphs, under 220 words) for ${profile.name} applying to "${role || "the role"}" at ${company || "the company"}.
Use ONLY facts in the profile: no invented scale, user counts, teamwork styles, years or skills. ${yrs >= 1.5 ? `Total professional experience is about ${Math.round(yrs)} years.` : 'Do not state any number of years; the candidate is early-career.'} Do not mention methodologies (agile, scrum, etc.) or practices unless written in the profile. Mention 2-3 things from the JD the candidate genuinely matches. No placeholders, no cliches, no dashes. Plain text, start with "Dear Hiring Team,", end with "Sincerely," and the name.
PROFILE: ${JSON.stringify(ctx)}
JD: ${this._condenseJd(jd, 2500)}`;
    return this._plain((await this._callWithFallback(prompt, { json: false, maxTokens: 600 }))).replace(/ ?\n ?/g, "\n");
  }

  // A short message to a recruiter, or to someone who could refer the candidate. The user reads, edits and sends it.
  // LinkedIn allows 200 characters in a connection note on a free account.
  async generateOutreach(jobText, profile, { role = "", company = "", to = "recruiter", format = "note" } = {}) {
    const LIMIT = format === "note" ? 200 : 900;
    const jd = String(jobText || ""), terms = (this.analyzeJobFit(jd, profile).matched || []).slice(0, 8);
    const hits = b => terms.filter(t => this.hasTerm(b, t)).length;
    const best = [...(profile.experience || []).slice(0, 2), ...(profile.projects || []).slice(0, 2)].flatMap(e => (e.bullets || []).map(b => ({ b: b.replace(/\*\*/g, ""), at: e.company || e.title })))
      .sort((x, y) => hits(y.b) - hits(x.b)).slice(0, 3);
    const facts = { name: profile.name, current: [profile.experience?.[0]?.role, profile.experience?.[0]?.company].filter(Boolean).join(" at "), skills: terms, work: best };
    const ask = to === "referral" ? "someone who works at the company, politely asking whether they would refer the candidate or share advice about the team. Do not claim to know them" : "the recruiter for this job, saying the candidate is interested and asking for a short chat";
    const shape = format === "note" ? "a LinkedIn connection note: 1-2 sentences, at most 180 characters including spaces. No subject, no sign-off"
      : 'a short email: first line "Subject: ...", an empty line, "Hi,", 2 short paragraphs (at most 90 words), then "Thanks," and the candidate\'s name';
    const prompt = `Write ${shape}. It is for ${ask}.
JOB: "${role || "the role"}" at ${company || "the company"}.
Use ONLY these facts, invent nothing (no numbers, years, skills, mutual contacts or praise of things you were not told): ${JSON.stringify(facts)}
Plain, friendly and specific: name one or two real things from the facts that fit the job. The recipient's name is unknown, so start with "Hi," and use no placeholders or brackets. No cliches, no emojis, no dashes.
JOB TEXT (short): ${this._condenseJd(jd, 1200)}
Return only the message text.`;
    let text = this._plain((await this._callWithFallback(prompt, { json: false, maxTokens: 400 }))).replace(/^["']|["']$/g, "").replace(/ ?\n ?/g, "\n").replace(/\*\*/g, "").trim();
    if (format === "note") text = text.replace(/^subject:.*\n+/i, "").replace(/\s*\n+\s*/g, " ");
    if (text.length > LIMIT) {   // cut at the last full sentence that fits
      const cut = text.slice(0, LIMIT), end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "), /[.?!]$/.test(cut) ? cut.length - 1 : -1);
      text = end > LIMIT * 0.4 ? cut.slice(0, end + 1) : this._clampText(text, LIMIT - 1);
    }
    // Anything the user must look at before sending: numbers that are in neither the resume nor the job, and placeholders.
    const source = this._profileText(profile) + " " + jd + " " + role + " " + company;
    const check = [...new Set([...(text.match(/\d+(?:[.,]\d+)*%?/g) || []).filter(n => !source.includes(n)), ...(text.match(/\[[^\]]{2,40}\]/g) || [])])];
    return { text, limit: format === "note" ? 200 : 0, check };
  }

  // One bullet from the user's own few words about a skill (any language). It may only say what those words say:
  // a new number or tool sends the user's words back instead. Returns { text, ok, note, check }.
  async draftBullet({ term, words, place, siblings = [], jobText = "" }) {
    const own = String(words || "").replace(/\s+/g, " ").trim();
    const prompt = `Turn the candidate's own words into ONE resume bullet in English.
SKILL IT MUST NAME: ${term}
WHERE: ${place.kind === "project" ? `project "${place.name}"` : `${place.role || "job"} at ${place.name}`}
CANDIDATE'S WORDS (may be in another language or have typos): ${JSON.stringify(own)}
Rules: say only what the words say. Never add a number, result, benefit, tool, scale or team that is not in them. Start with a past-tense verb. One sentence, at most 110 characters, plain wording, no "I".
STYLE of the other bullets there: ${JSON.stringify(siblings.slice(0, 2))}
Return only the bullet text.`;
    const raw = this._plain(await this._callWithFallback(prompt, { json: false, maxTokens: 300 })).split("\n").map(l => l.trim()).filter(Boolean)[0] || "";
    let text = raw.replace(/\*\*/g, "").replace(/^["'\u2022*-]+\s*|["']+$/g, "").trim();
    // A tacked-on benefit ("..., improving reliability") that the user never mentioned is cut off.
    const CLAIM = /\b(improv|reduc|increas|enhanc|boost|ensur|streamlin|optimi[sz]|accelerat|result|enabl|sav|scalab|robust|seamless|efficien|reliab|faster)\w*/gi;
    const said = c => own.toLowerCase().includes(c.toLowerCase().slice(0, 5));
    const tail = /,?\s+(?:to\s+(?:improve|reduce|increase|enhance|boost|ensure|streamline|optimi[sz]e|accelerate|enable)|(?:improving|reducing|increasing|enhancing|boosting|ensuring|streamlining|optimi[sz]ing|accelerating|resulting|enabling|saving))\b.*$/i.exec(text);
    if (tail && tail.index > 20 && !(tail[0].match(CLAIM) || []).every(said)) text = text.slice(0, tail.index);
    const known = `${own} ${term} ${place.name}`, extra = techSpans(text).map(s => s.term).filter(t => !this.hasTerm(known, t));
    const digits = (text.match(/\d+(?:[.,]\d+)*/g) || []).filter(d => !known.includes(d));
    const back = why => ({ text: AegisBulletDraft.tidy(own, siblings), ok: false, note: why, check: [] });
    if (text.length < 12) return back("AI gave no usable line, so these are your own words.");
    if (digits.length) return back(`AI added a number you did not write (${digits.join(", ")}), so these are your own words.`);
    if (extra.some(isTool)) return back(`AI added a tool you did not write (${extra.filter(isTool).join(", ")}), so these are your own words.`);
    if (!this.hasTerm(text, term)) return back(`AI left out ${term}, so these are your own words.`);
    return { text: AegisBulletDraft.tidy(text, siblings), ok: true, note: "", check: [...new Set([...extra, ...(text.match(CLAIM) || []).filter(c => !said(c))])] };
  }

  // Suggest stronger wording for weak bullets. It may only reword: no new numbers, tools or claims.
  // It also asks the candidate for the real number or result to add. One AI call for up to 8 bullets.
  async improveBullets(items, resume, jdText = "") {
    const list = (items || []).slice(0, 8).filter(x => x && x.id && x.text);
    if (!list.length) return [];
    const prompt = `Improve weak resume bullets for this job. For each bullet return a better version and a question.
RULES for "improved": keep every fact, tool and proper noun of the original. NEVER add a number, percentage, scale, tool, team size or claim that is not already in the bullet. Start with a strong past-tense verb. One sentence, at most 112 characters. Mirror the job's wording only where the bullet already says the same thing. If the bullet cannot be improved without inventing something, return it unchanged.
RULE for "ask": one short question that asks the candidate for a REAL number or result they could add (for example "How many users or requests did this serve?"). Use "" if not useful.
JOB (short): ${this._condenseJd(jdText, 1800) || "(not available)"}
BULLETS (JSON): ${JSON.stringify(list.map(x => ({ id: x.id, text: x.text, problems: x.issues })))}
Return ONLY JSON: {"items":[{"id":"","improved":"","ask":""}]}`;
    const raw = JSON.parse(this._cleanJsonResponse(await this._callWithFallback(prompt, { maxTokens: 1100 })));
    const arr = Array.isArray(raw) ? raw : (raw.items || raw.bullets || []);
    const allowed = this._allowed(resume || {}, { matched: [] });
    return list.map(x => {
      const r = arr.find(a => a && a.id === x.id) || {};
      let improved = this._plain(String(r.improved || "")).replace(/\*\*/g, "");
      const digits = s => (String(s).match(/\d+(?:\.\d+)?/g) || []).join(",");
      const ok = improved && improved !== x.text && improved.length <= 118 &&
        digits(improved) === digits(x.text) &&                       // no invented numbers, ever
        this._bulletOk(improved, x.text, allowed, [], x.text, []);
      return { id: x.id, improved: ok ? improved : "", ask: this._plain(String(r.ask || "")).slice(0, 140) };
    });
  }

  async answerScreeningQuestion(question, jobContext, profile, extra = {}) {
    const inputType = extra.inputType || "textarea";
    const styleGuide = inputType === "number"
      ? "Return ONLY a single non-negative number (integer or decimal, no units or extra words) taken from the facts. If the facts do not give it, return the single word UNKNOWN."
      : inputType === "text"
        ? "Give a concise 1-line answer (under 80 characters, plain value or short phrase, no filler)."
        : "Answer in first person, 2-4 sentences, using only facts below.";
    const prompt = `You are ${profile?.name || "a candidate"} answering an employer's application question. ${styleGuide} ${inputType === "number" ? "Never guess a number." : "If the facts do not support an answer, give a brief honest answer without inventing numbers, years or skills."}
FACTS: ${JSON.stringify({ summary: profile?.summary, skills: profile?.skills, experience: (profile?.experience || []).map(e => ({ role: e.role, company: e.company, bullets: e.bullets })), ...extra })}
JOB: ${this._condenseJd(jobContext, 2000)}
QUESTION: "${question}"
Return only the answer text.`;
    try {
      let ans = this._plain(await this._callWithFallback(prompt, { json: false, wait: false })).replace(/^["']|["']$/g, "");
      if (inputType === "number") {
        const m = ans.match(/\d+(?:\.\d+)?/);
        ans = m ? m[0] : "";
      } else if (extra.maxLength > 0 && ans.length > extra.maxLength) {
        ans = this._clampText(ans, extra.maxLength).replace(/\.$/, "");
      }
      return ans;
    } catch (e) {
      return "";
    }
  }

  // ---------- Text helpers ----------
  // Models sprinkle non-breaking hyphens and curly quotes; keep resumes plain.
  _plain(str) {
    return typeof str !== "string" ? str : str
      .replace(/[\u2010\u2011\u2012]/g, "-").replace(/[\u2013\u2014\u2015]/g, "-")
      .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u00A0\u202F\u2009]/g, " ").replace(/[ \t]{2,}/g, " ").trim();
  }

  // Does the bullet's own work already relate to this keyword (shared word stem or a known synonym)?
  _related(term, orig) {
    const low = String(orig).toLowerCase();
    if ((ALT[term.toLowerCase()] || []).some(a => low.includes(a))) return true;
    return term.toLowerCase().split(/[^a-z]+/).filter(w => w.length >= 4 && !["with", "data", "code"].includes(w)).some(w => low.includes(w.slice(0, 4)));
  }

  _soften(str) {
    return String(str).replace(/\b(proven|extensive|strong|deep) (experience|expertise|knowledge) (in|with|of)\b/gi, "experience in")
      .replace(/\bexpertise (in|with)\b/gi, "knowledge of").replace(/\b(proficient|expert) (in|with|at)\b/gi, "skilled in");
  }

  _clampText(str, maxLen = 300) {
    if (!str || typeof str !== "string") return str;
    const t = str.trim();
    if (t.length <= maxLen) return t;
    const sliced = t.slice(0, maxLen);
    const sp = sliced.lastIndexOf(" ");
    let res = sp > maxLen * 0.7 ? sliced.slice(0, sp) : sliced;
    res = res.replace(/[,;:\-\s]+$/, "");
    return /[.!?]$/.test(res) ? res : res + ".";
  }

  _clampBullet(str, maxLen = 115) {
    if (!str || typeof str !== "string") return str;
    const t = str.trim().replace(/[‐-―]/g, "-");
    if (t.replace(/\*\*/g, "").length <= maxLen) return t;
    // Slice by visible characters so **bold** markers never get split mid-token or count against visible budget.
    let vis = 0, rawCut = 0;
    for (let i = 0; i < t.length; i++) {
      if (t[i] === "*" && t[i + 1] === "*") { i++; rawCut = i + 1; continue; }
      if (vis >= maxLen) break;
      vis++;
      rawCut = i + 1;
    }
    const sliced = t.slice(0, rawCut);
    const sp = sliced.lastIndexOf(" ");
    let res = (sp > rawCut * 0.7 ? sliced.slice(0, sp) : sliced).replace(/[,;:\-\s]+$/, "");
    res = res.replace(/\*\*$/, "").trim();
    if ((res.match(/\*\*/g) || []).length % 2) res += "**";
    return res.replace(/\*\*\*\*$/, "");
  }

  _limitBold(str, max = 2) {
    if (!str || typeof str !== "string") return str || "";
    let n = 0;
    let res = str.replace(/\*\*(.*?)\*\*/g, (m, c) => (++n <= max ? `**${c}**` : c));
    if ((res.match(/\*\*/g) || []).length % 2) res = res.replace(/\*\*/g, "");
    return res;
  }

  // ---------- Providers ----------
  // Tries every saved key of the preferred engine, then every key of the other engine.
  // A key that is rate-limited (429) or invalid (400/401/403) is put on a short cooldown and skipped
  // by later calls, so we stop hammering it. Errors of all attempts are reported.
  _keyId(k) { return String(k).slice(-6) + String(k).length; }
  async _loadCool() {
    if (this._cool) return;
    this._cool = {};
    try { this._cool = (await chrome.storage.local.get("keyCooldown")).keyCooldown || {}; } catch (e) {}
  }
  // why: "limit" (per-minute rate limit), "daily" (daily quota) or "invalid" (key rejected). Shown in the panel's key meter.
  async _setCool(key, ms, why = "limit") {
    this._cool = null;
    await this._loadCool();
    const now = Date.now();
    this._cool[this._keyId(key)] = now + ms;
    for (const k of Object.keys(this._cool)) if (this._cool[k] < now) delete this._cool[k];
    let whyMap = {};
    try { whyMap = (await chrome.storage.local.get("keyCooldownWhy")).keyCooldownWhy || {}; } catch (e) {}
    whyMap[this._keyId(key)] = why;
    for (const k of Object.keys(whyMap)) if (!(this._cool[k] > now)) delete whyMap[k];
    try { await chrome.storage.local.set({ keyCooldown: this._cool, keyCooldownWhy: whyMap }); } catch (e) {}
  }

  // Local only, no API call: which saved keys can be used now, and when a resting one is free again.
  async keyStatus(now = Date.now()) {
    this._cool = null;
    await this._loadCool();
    let whyMap = {};
    try { whyMap = (await chrome.storage.local.get("keyCooldownWhy")).keyCooldownWhy || {}; } catch (e) {}
    const NAME = { gemini: "Gemini", groq: "Groq", openrouter: "OpenRouter" };
    const order = [this.preferred, "gemini", "groq", "openrouter"].filter((p, i, a) => a.indexOf(p) === i && NAME[p]);
    const keysOf = p => p === "gemini" ? this.geminiKeys : p === "groq" ? this.groqKeys : this.openrouterKeys;
    const out = [];
    for (const p of order) keysOf(p).forEach((key, i) => {
      const id = this._keyId(key), until = this._cool[id] > now ? this._cool[id] : 0;
      out.push({ provider: p, label: `${NAME[p]} key ${i + 1}`, state: !until ? "ready" : whyMap[id] === "invalid" ? "invalid" : whyMap[id] === "daily" ? "daily" : "limit", until });
    });
    return out;
  }

  // ---------- Usage ledger: what this extension used today, limits the providers reported, and fallbacks ----------
  // Stored locally in chrome.storage.local ("aiUsage"). No provider reports free Gemini quota, so Gemini numbers are
  // counted here; Groq's limits come from its response headers; OpenRouter's from its /key endpoint (on request).
  static pacificDay(now = Date.now()) {   // Gemini's daily quota resets at midnight Pacific time
    try { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(now); } catch (e) { return new Date(now).toISOString().slice(0, 10); }
  }
  static _ledger(fn) {
    AIService._lq = (AIService._lq || Promise.resolve()).then(async () => {
      try {
        const l = (await chrome.storage.local.get("aiUsage")).aiUsage || {};
        const day = AIService.pacificDay();
        if (l.day !== day) { l.day = day; l.models = {}; }
        l.models = l.models || {}; l.limits = l.limits || {}; l.groq = l.groq || {}; l.events = l.events || [];
        fn(l);
        await chrome.storage.local.set({ aiUsage: l });
      } catch (e) {}
    });
    return AIService._lq;
  }
  static shortModel(m) { return String(m || "").replace(/^models\//, "").replace(/^(openai|meta-llama|google|qwen)\//, "").replace(/:free$/, ""); }
  // "1m30.5s", "7.66s", "250ms" -> seconds
  static parseDuration(str) {
    const m = /^(?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)s)?(?:([\d.]+)ms)?$/.exec(String(str || "").trim());
    if (!m || !String(str || "").trim()) return null;
    return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) + (+m[4] || 0) / 1000;
  }
  // Google's 429 body names the exhausted quota and its value; learn the real free-tier limit from it.
  static geminiQuota(body) {
    const out = {};
    try {
      const err = JSON.parse(body).error || {};
      for (const d of err.details || []) for (const v of d.violations || []) {
        const id = String(v.quotaId || v.quotaMetric || ""), n = +v.quotaValue;
        if (!n) continue;
        if (/PerDay/i.test(id)) out.rpd = n;
        else if (/Token/i.test(id) && /PerMinute/i.test(id)) out.tpm = n;
        else if (/PerMinute/i.test(id)) out.rpm = n;
      }
      if (!Object.keys(out).length) {
        const m = /limit:\s*(\d+)/i.exec(String(err.message || ""));
        if (m) out[/per[\s_-]*day|daily/i.test(err.message) ? "rpd" : "rpm"] = +m[1];
      }
    } catch (e) {}
    return Object.keys(out).length ? out : null;
  }
  // One provider attempt finished (ok or failed). Records counts, learned limits, Groq headers and the trail used for "fell back" notes.
  _note(provider, model, ok, info = {}) {
    const NAME = { gemini: "Gemini", groq: "Groq", openrouter: "OpenRouter" };
    const keyLabel = this._ctx?.label || NAME[provider];
    const label = `${keyLabel} \u00b7 ${AIService.shortModel(model)}`;
    (this._trail = this._trail || []).push({ label, ok, why: info.why || "" });
    if (ok) this._last = { provider, model, label };
    const k = `${provider}|${model}`, now = Date.now();
    AIService._ledger(l => {
      const m = l.models[k] = l.models[k] || { req: 0, tok: 0, fail: 0 };
      if (ok) { m.req++; m.tok += info.tokens || 0; } else m.fail++;
      if (info.quota) l.limits[k] = { ...(l.limits[k] || {}), ...info.quota, at: now };
      if (info.headers) l.groq[`${keyLabel}|${model}`] = { key: keyLabel, model, ...info.headers, at: now };
    });
  }
  // A fallback happened if an earlier attempt failed and a later one answered.
  _noteFallback() {
    const bad = (this._trail || []).find(t => !t.ok);
    if (!bad || !this._last) return;
    const ev = { at: Date.now(), from: bad.label, to: this._last.label, why: bad.why || "failed" };
    AIService._ledger(l => {
      l.last = { label: this._last.label, at: ev.at };
      const top = l.events[0];
      if (!(top && top.from === ev.from && top.to === ev.to && ev.at - top.at < 60000)) l.events.unshift(ev);
      l.events = l.events.slice(0, 12);
    });
  }
  static whyText(e) { return e?.status === 429 ? (e.daily ? "daily limit" : "rate limit") : [401, 403].includes(e?.status) || e?.fatal ? "key rejected" : e?.status ? `error ${e.status}` : "failed"; }

  // Ask OpenRouter how much of the free daily quota this key has used (only when the user asks; one small request).
  async refreshOpenRouterUsage() {
    const key = this.openrouterKeys[0];
    if (!key) return null;
    const res = await fetch("https://openrouter.ai/api/v1/key", { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(12000) });
    if (!res.ok) throw this._apiError("OpenRouter", res.status, await res.text(), res.headers.get("retry-after"));
    const d = (await res.json()).data || {};
    const f = d.free_model_daily_requests;
    const snap = f && typeof f.limit === "number" ? { used: f.used, limit: f.limit, remaining: f.remaining } : { used: d.usage, limit: d.limit ?? null, remaining: d.limit_remaining ?? null };
    snap.at = Date.now(); snap.free = !!d.is_free_tier;
    await AIService._ledger(l => { l.openrouter = snap; });
    return snap;
  }

  async _callWithFallback(prompt, opts = {}) {
    await this._loadCool();
    const order = [this.preferred, "gemini", "groq", "openrouter"].filter((p, i, a) => a.indexOf(p) === i && ["gemini", "groq", "openrouter"].includes(p));
    const keysOf = p => p === "gemini" ? this.geminiKeys : p === "groq" ? this.groqKeys : this.openrouterKeys;
    const NAME = { gemini: "Gemini", groq: "Groq", openrouter: "OpenRouter" };
    const all = [];
    for (const p of order) keysOf(p).forEach((key, i) => all.push({ p, key, i }));
    const now = Date.now();
    const ready = all.filter(a => !(this._cool[this._keyId(a.key)] > now));
    const errors = [];
    all.filter(a => !ready.includes(a)).forEach(a => errors.push(`${NAME[a.p]} key ${a.i + 1}: cooling down (limit hit or invalid)`));
    if (all.length && !ready.length) {   // every key is cooling down: do not hit the APIs again
      const wait = Math.max(5, Math.ceil((Math.min(...all.map(a => this._cool[this._keyId(a.key)])) - now) / 1000));
      throw new Error(`All keys are rate-limited or invalid right now. Retry in ~${wait}s, add another key, or fix the key in Settings.`);
    }
    const est = Math.ceil(String(prompt).length / 3.4) + (opts.maxTokens || 3000);
    if (!opts.retried) this._trail = [];
    for (const a of ready) {
      this._ctx = { label: `${NAME[a.p]} key ${a.i + 1}` };
      try {
        if (a.p === "groq") await this._pace(a.key, est);
        const r = a.p === "gemini" ? await this._callGemini(prompt, a.key, opts) : a.p === "groq" ? await this._callGroq(prompt, a.key, opts) : await this._callOpenRouter(prompt, a.key, opts);
        if (r?.trim()) { this._noteFallback(); return r; }
      } catch (e) {
        errors.push(`${NAME[a.p]} key ${a.i + 1}: ${e.message}`);
        if (!(this._trail || []).some(t => t.label.startsWith(this._ctx.label) && !t.ok)) this._trail.push({ label: this._ctx.label, ok: false, why: AIService.whyText(e) });
        if (e.status === 429) {
          const coolMs = e.daily ? 15 * 60 * 1000 : Math.min(Math.max((+e.retryAfter || 30) * 1000, 20000), 120000);
          await this._setCool(a.key, coolMs, e.daily ? "daily" : "limit");
        } else if ([401, 403].includes(e.status) || e.fatal) {
          await this._setCool(a.key, 10 * 60 * 1000, "invalid");
        }
      }
    }
    // Short rate limit: wait for the first key to free up and try once more (not for autofill answers).
    if (opts.wait !== false && !opts.retried) {
      const waits = all.map(a => (this._cool[this._keyId(a.key)] || 0) - Date.now()).filter(ms => ms > 0 && ms <= 35000);
      if (waits.length) {
        await this._sleep(Math.min(...waits) + 500);
        return this._callWithFallback(prompt, { ...opts, retried: true });
      }
    }
    throw new Error(errors.length ? errors.join(" | ") : "No AI key configured. Add a Gemini or Groq key in Settings.");
  }

  async _sleep(ms) {
    // Touch an extension API while waiting so the service worker is not shut down.
    for (let left = ms; left > 0; left -= 10000) {
      await new Promise(r => setTimeout(r, Math.min(left, 10000)));
      try { await chrome.storage.local.get("keyCooldown"); } catch (e) {}
    }
  }

  // Groq free tier allows ~8k tokens per minute per model, counting the requested output size.
  // Serialize per key and spread calls so concurrent or rapid requests do not trip TPM limits.
  async _pace(key, est) {
    const LIMIT = 6800, WINDOW = 60000;
    AIService._tpm = AIService._tpm || {};
    AIService._paceQueue = AIService._paceQueue || {};
    const prev = AIService._paceQueue[key] || Promise.resolve();
    const runPace = async () => {
      const w = AIService._tpm[key] = (AIService._tpm[key] || []).filter(x => Date.now() - x.t < WINDOW);
      let used = w.reduce((n, x) => n + x.n, 0);
      while (w.length && (used + est > LIMIT || est >= LIMIT)) {
        const wait = w[0].t + WINDOW - Date.now() + 300;
        if (wait > 45000) break;
        await this._sleep(Math.max(wait, 200));
        while (w.length && Date.now() - w[0].t >= WINDOW) w.shift();
        used = w.reduce((n, x) => n + x.n, 0);
      }
      w.push({ t: Date.now(), n: est });
    };
    const next = prev.then(runPace, runPace);
    AIService._paceQueue[key] = next;
    return next;
  }

  _apiError(name, status, body, retryAfter) {
    let msg = String(body || "");
    try { msg = JSON.parse(msg).error?.message || msg; } catch (e) {}
    const e = new Error(`${name} ${status}: ${msg.replace(/\s+/g, " ").slice(0, 110)}`);
    e.status = status;
    let secs = parseFloat(retryAfter) || 0;
    const m = /try again in\s+(?:(\d+)m)?\s*([\d.]+)(ms|s)/i.exec(msg);
    if (!secs && m) secs = (m[3] === "ms" ? parseFloat(m[2]) / 1000 : parseFloat(m[2])) + (m[1] ? +m[1] * 60 : 0);
    const g = /retry(?:Delay)?\D{0,6}([\d.]+)s/i.exec(String(body || ""));
    if (!secs && g) secs = parseFloat(g[1]);
    e.retryAfter = secs;
    e.daily = /per day|PerDay|daily/i.test(msg) || /PerDay/.test(String(body || ""));
    return e;
  }

  // OpenRouter: free models rotate, so pick from the live list (free = zero price) instead of hard-coding names.
  async _openrouterModels() {
    if (AIService._orModels && Date.now() - AIService._orModels.at < 6 * 3600 * 1000) return AIService._orModels.list;
    let list = [];
    try {
      const res = await fetch("https://openrouter.ai/api/v1/models", { signal: AbortSignal.timeout(15000) });
      const data = (await res.json()).data || [];
      const size = id => { const m = id.match(/(\d+(?:\.\d+)?)b\b/i); return m ? parseFloat(m[1]) : 99; };
      const rank = id => { const i = ["gemma", "llama", "gpt-oss", "qwen", "mistral", "nemotron", "ling"].findIndex(k => id.includes(k)); return i < 0 ? 99 : i; };
      list = data.filter(m => m.id.endsWith(":free") && String(m.pricing?.prompt) === "0" && String(m.pricing?.completion) === "0" && (m.context_length || 0) >= 16000 && size(m.id) >= 7)
        .map(m => m.id).sort((a, b) => rank(a) - rank(b));
    } catch (e) {}
    if (!list.length) list = ["google/gemma-4-31b-it:free", "google/gemma-4-26b-a4b-it:free"];
    AIService._orModels = { list, at: Date.now() };
    return list;
  }

  async _callOpenRouter(prompt, apiKey, opts = {}) {
    const models = (await this._openrouterModels()).slice(0, 3);
    let lastError = null;
    for (const model of models) {
      try {
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, "X-Title": "Auto Job Resume Tailor" },
          body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }], temperature: 0.2, max_tokens: opts.maxTokens || 3000 }),
          signal: AbortSignal.timeout(45000)
        });
        if (!res.ok) {
          const e = this._apiError("OpenRouter", res.status, await res.text(), res.headers.get("retry-after"));
          if (res.status === 401 || res.status === 403) e.fatal = true;   // bad key: other models fail too
          this._note("openrouter", model, false, { why: AIService.whyText(e) });
          throw e;
        }
        const body = await res.json();
        const content = body.choices?.[0]?.message?.content;
        if (content && content.trim()) { this._note("openrouter", model, true, { tokens: body.usage?.total_tokens || 0 }); return content; }
      } catch (e) { lastError = e; if (e.fatal) break; }
    }
    throw lastError || new Error("OpenRouter returned an empty response.");
  }

  async _callGroq(prompt, apiKey, opts = {}) {
    const models = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];
    let lastError = null;
    for (const model of models) {
      const payload = { model, messages: [{ role: "user", content: prompt }], temperature: 0.2, max_tokens: opts.maxTokens || 3000 };
      if (opts.json !== false) payload.response_format = { type: "json_object" };
      if (model.startsWith("openai/gpt-oss")) payload.reasoning_effort = "low";
      try {
        const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(30000)
        });
        // Groq reports its real remaining quota on every answer.
        const hdr = n => res.headers.get(n);
        const num = v => (v == null || v === "" || isNaN(+v) ? null : +v);
        const sec = v => AIService.parseDuration(v);
        const headers = { limitTok: num(hdr("x-ratelimit-limit-tokens")), remainTok: num(hdr("x-ratelimit-remaining-tokens")), limitReq: num(hdr("x-ratelimit-limit-requests")), remainReq: num(hdr("x-ratelimit-remaining-requests")) };
        if (sec(hdr("x-ratelimit-reset-tokens")) != null) headers.resetTok = Date.now() + sec(hdr("x-ratelimit-reset-tokens")) * 1000;
        if (sec(hdr("x-ratelimit-reset-requests")) != null) headers.resetReq = Date.now() + sec(hdr("x-ratelimit-reset-requests")) * 1000;
        const hasHdr = Object.values(headers).some(v => v != null);
        if (!res.ok) {
          const e = this._apiError("Groq", res.status, await res.text(), res.headers.get("retry-after"));
          if (res.status === 401 || res.status === 403) e.fatal = true;   // bad key: other models will fail too
          this._note("groq", model, false, { why: AIService.whyText(e), headers: hasHdr ? headers : null });
          throw e;
        }
        const body = await res.json();
        const content = body.choices?.[0]?.message?.content;
        if (content && content.trim()) { this._note("groq", model, true, { tokens: body.usage?.total_tokens || 0, headers: hasHdr ? headers : null }); return content; }
      } catch (e) { lastError = e; if (e.fatal) break; }
    }
    throw lastError || new Error("Groq returned an empty response.");
  }

  async _geminiModels(apiKey, refresh = false) {
    if (!refresh && AIService._gemModels && Date.now() - AIService._gemModels.at < 6 * 3600 * 1000) {
      return AIService._gemModels.list;
    }
    const fallback = ["gemini-flash-latest", "gemini-3.8-flash", "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"];
    let list = [];
    if (apiKey) {
      try {
        const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=100", {
          headers: { "x-goog-api-key": apiKey },
          signal: AbortSignal.timeout(12000)
        });
        if (res.ok) {
          const data = (await res.json()).models || [];
          const skip = /(embedding|imagen|veo|aqa|tts|audio|robotics|bison|gecko|learnlm|computer-use|image|deep-research)/i;
          const rank = id => {
            if (id === "gemini-flash-latest") return 0;
            if (/^gemini-4-hydrogen/i.test(id)) return 1;
            if (/flash-lite/i.test(id)) return 4;
            if (/flash/i.test(id)) return 3;
            if (/hydrogen|neon/i.test(id)) return 5;
            if (/pro|carbon|argon/i.test(id)) return 6;
            if (/gemma/i.test(id)) return 7;
            return 8;
          };
          list = data
            .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
            .map(m => String(m.name || "").replace(/^models\//, ""))
            .filter(id => id && !skip.test(id))
            .sort((a, b) => rank(a) - rank(b) || b.localeCompare(a));
        } else if (refresh) {
          throw this._apiError("Gemini", res.status, await res.text(), res.headers.get("retry-after"));
        }
      } catch (e) {
        if (refresh) throw e;
      }
    }
    if (!list.length) return fallback;
    // Ensure proven defaults stay available in fallback order if not already listed
    fallback.forEach(m => { if (!list.includes(m) && m !== "gemini-flash-latest") list.push(m); });
    AIService._gemModels = { list, at: Date.now() };
    return list;
  }

  async listGeminiModels(apiKey, refresh = true) {
    return this._geminiModels(apiKey, refresh);
  }

  async _callGemini(prompt, apiKey, opts = {}) {
    const live = await this._geminiModels(apiKey, false);
    const chosen = this.geminiModel && this.geminiModel !== "auto" ? [this.geminiModel] : [];
    const models = [...new Set([...chosen, ...live])].slice(0, 4);
    let lastError = null;
    for (const model of models) {
      let allowJsonMime = opts.json !== false;
      let allowThinkingOff = /^gemini-2\.5-flash/i.test(model);
      for (let attempt = 0; attempt < 3; attempt++) {
        const generationConfig = { temperature: 0.3, maxOutputTokens: Math.max(opts.maxTokens || 3000, 1500) };
        if (allowJsonMime) generationConfig.responseMimeType = "application/json";
        if (allowThinkingOff) generationConfig.thinkingConfig = { thinkingBudget: 0 };
        try {
          const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig }),
            signal: AbortSignal.timeout(45000)
          });
          if (!res.ok) {
            const rawBody = await res.text();
            if (res.status === 400 && allowThinkingOff && /thinkingConfig|thinking_budget|thinking/i.test(rawBody)) {
              allowThinkingOff = false;
              continue;
            }
            if (res.status === 400 && allowJsonMime && /responseMimeType|JSON mode/i.test(rawBody)) {
              allowJsonMime = false;
              continue;
            }
            const e = this._apiError("Gemini", res.status, rawBody, res.headers.get("retry-after"));
            if ([401, 403].includes(res.status) || (res.status === 400 && /api[\s_-]?key|API_KEY_INVALID|key not valid/i.test(rawBody))) {
              e.fatal = true;
            }
            this._note("gemini", model, false, { why: AIService.whyText(e), quota: res.status === 429 ? AIService.geminiQuota(rawBody) : null });
            throw e;
          }
          const data = await res.json();
          const parts = data.candidates?.[0]?.content?.parts || [];
          const text = (parts.some(p => !p.thought) ? parts.filter(p => !p.thought) : parts).map(p => p.text).join("");
          if (text && text.trim()) { this._note("gemini", model, true, { tokens: data.usageMetadata?.totalTokenCount || 0 }); return text; }
          break;
        } catch (e) {
          lastError = e;
          break;
        }
      }
      if (lastError?.fatal) break;
    }
    throw lastError || new Error("Gemini returned an empty response.");
  }

  _cleanJsonResponse(text) {
    if (!text) return "{}";
    let c = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
    const a = c.indexOf("{"), b = c.lastIndexOf("}");
    return a !== -1 && b > a ? c.slice(a, b + 1) : c;
  }

  async ping() {
    const r = await this._callWithFallback('Reply with exactly this JSON and nothing else: {"ok":true}', { wait: false });
    return /ok/i.test(r);
  }
}

if (typeof module !== "undefined" && module.exports) { require("./skill-uses.js"); require("./bullet-draft.js"); module.exports = { AIService, isTool, techSpans, joinTo, tailOf, askedOnly, scoreOf }; }
