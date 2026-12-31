import type { AssistantConversation } from "@/types";

export const SUGGESTED_PROMPTS: string[] = [
  "Create my study plan for today",
  "Which course should I prioritize?",
  "Explain my upcoming deadlines",
  "Help me catch up on missed tasks",
  "Review my weekly progress",
  "Suggest a revision schedule",
];

export const MOCK_CONVERSATIONS: AssistantConversation[] = [
  {
    id: "conv-daa-plan",
    title: "Today's priority & DAA plan",
    messages: [
      {
        id: "msg-1",
        role: "user",
        timestamp: "09:12 AM",
        content:
          "Which course should I prioritize today to stay on track for my January deadlines?",
      },
      {
        id: "msg-2",
        role: "assistant",
        timestamp: "09:12 AM",
        content: "",
        highlights: [
          { text: "Prioritize " },
          { text: "Data Structures and Algorithms", strong: true },
          { text: " today. You have " },
          { text: "29.2 hours", strong: true },
          { text: " remaining with a target deadline of " },
          { text: "Jan 12, 2027", strong: true },
          { text: " (13 days away), and one overdue session on Graph Traversal." },
        ],
        planCard: {
          title: "Suggested Focus Plan · Today",
          totalLabel: "1h 30m total",
          items: [
            {
              id: "plan-1",
              title: "1. Dynamic Programming (New)",
              durationLabel: "45 min",
            },
            {
              id: "plan-2",
              title: "2. Graph Traversal — BFS & DFS (Catch-up)",
              durationLabel: "45 min",
            },
          ],
        },
      },
    ],
  },
  {
    id: "conv-graph-traversal",
    title: "Catch up on Graph Traversal",
    messages: [
      {
        id: "msg-gt-1",
        role: "user",
        timestamp: "Yesterday",
        content: "I missed Graph Traversal on Tuesday. How can I fit it in?",
      },
      {
        id: "msg-gt-2",
        role: "assistant",
        timestamp: "Yesterday",
        content: "",
        highlights: [
          { text: "You can move " },
          { text: "Graph Traversal — BFS & DFS", strong: true },
          { text: " into your open " },
          { text: "Thursday afternoon slot (14:00 – 14:45)", strong: true },
          { text: " without delaying your React.js or Next.js milestones." },
        ],
      },
    ],
  },
  {
    id: "conv-jan-deadlines",
    title: "January deadline review",
    messages: [
      {
        id: "msg-jd-1",
        role: "user",
        timestamp: "Dec 28",
        content: "Give me a quick overview of my January 2027 deadlines.",
      },
      {
        id: "msg-jd-2",
        role: "assistant",
        timestamp: "Dec 28",
        content: "",
        highlights: [
          { text: "You have 3 target deadlines in January: " },
          { text: "DSA (Jan 12)", strong: true },
          { text: ", " },
          { text: "React.js (Jan 18)", strong: true },
          { text: ", and " },
          { text: "Next.js (Jan 25)", strong: true },
          { text: ". React.js is ahead of schedule; DSA needs the highest focus this week." },
        ],
      },
    ],
  },
];
