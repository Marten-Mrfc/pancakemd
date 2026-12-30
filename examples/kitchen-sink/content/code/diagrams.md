---
title: Diagrams
description: Mermaid, drawn while the site builds.
---

```mermaid title="From movement to light"
flowchart LR
  A[Motion sensor] --> B{Is it dark?}
  B -->|yes| C[Turn the lamp on]
  B -->|no| D[Do nothing]
  C --> E[(Log)]
  subgraph Porch
    C
    D
  end
```

## Kinds

### Sequence

```mermaid
sequenceDiagram
  participant App
  participant Hub
  App->>Hub: dim("porch", 40)
  activate Hub
  Hub-->>App: 200 OK
  deactivate Hub
  Note over App,Hub: Repeats every minute
  loop Every minute
    App->>Hub: status
  end
```

### States

```mermaid
stateDiagram-v2
  [*] --> Off
  Off --> On: motion
  On --> Off: timeout
  On --> [*]
```

### Classes

```mermaid
classDiagram
  Light <|-- Porch
  Light : +int level
  Light : +dim(by) void
  class Porch{
    +motion()
  }
```

### Tables of a database

```mermaid
erDiagram
  ROOM ||--o{ LAMP : has
  LAMP { string name
   int level }
```

### Planning

```mermaid
gantt
  title Release
  dateFormat YYYY-MM-DD
  section Build
  Engine :a1, 2026-12-01, 10d
  Theme :after a1, 5d
```

### Shares

```mermaid
pie title Lamps per room
  "Porch" : 4
  "Garden" : 9
  "Hall" : 2
```

### Git branches

```mermaid
gitGraph
  commit
  branch dim
  commit
  checkout main
  merge dim
```

### Mind map

```mermaid
mindmap
  root((Lights))
    Inside
      Hall
    Outside
      Porch
      Garden
```

### Timeline

```mermaid
timeline
  title History
  2024 : First lamp
  2025 : Schedules : Scenes
```

## Awkward cases

### Colours of its own

```mermaid
flowchart LR
  A[Day] --> B[Night]
  classDef dark fill:#223344,color:#ffffff,stroke:#8899aa
  class B dark
```

### Long labels

```mermaid
flowchart TD
  A["A lamp that has not answered for more than five minutes is marked as offline"] --> B["The next schedule tries again, and the app shows a warning until then"]
```

### Very wide

```mermaid
flowchart LR
  A[Sensor] --> B[Gateway] --> C[Queue] --> D[Rules] --> E[Schedules] --> F[Lights] --> G[Log] --> H[Report] --> I[Archive]
```

### One box, with a name for screen readers

```mermaid
flowchart LR
  accTitle: The hub on its own
  A[Hub]
```

### Inside an aside

:::note
```mermaid
flowchart LR
  A[Porch] --> B[Garden]
```
:::
