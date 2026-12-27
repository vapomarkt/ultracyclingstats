export async function register(): Promise<void> {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NODE_ENV !== "test" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    const { startBackgroundScheduler } = await import(
      "./lib/sources/scheduler"
    );
    startBackgroundScheduler();
  }
}
