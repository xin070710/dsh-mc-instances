import { Rpc } from "@opencode/plugin/rpc"

export interface McInstancesStatus {
  online: boolean
  embedUrl: string
  runningCount: number
}

export const McInstancesRpc = Rpc.define({
  id: "mc-instances-companion",
  methods: {
    ensureServer: {
      input: { type: "object", additionalProperties: false },
      output: {
        type: "object",
        properties: {
          online: { type: "boolean" },
          embedUrl: { type: "string" },
          runningCount: { type: "number" },
        },
        required: ["online", "embedUrl", "runningCount"],
        additionalProperties: false,
      },
    },
    probeWorkspace: {
      input: {
        type: "object",
        properties: { workspace: { type: "string" } },
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          hasProjects: { type: "boolean" },
          projectCount: { type: "number" },
        },
        required: ["hasProjects", "projectCount"],
        additionalProperties: false,
      },
    },
  },
  events: {},
} as const)
