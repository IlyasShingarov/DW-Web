export {};

declare global {
  interface Window {
    __DW_TEST_RUN_ID__?: string;
    __DW_SCENARIO_CONTROL__?: {
      getTrace(): Array<{ operation: string }>;
      assertSatisfied(): void;
    };
  }
}
