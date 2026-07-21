// Runs before the app's client code on every route, including the not-found
// boundary — which an inline <script> in a layout cannot do, because React
// serialises component-rendered scripts into the flight payload instead of
// emitting them as executable tags.
//
// React's performance-track instrumentation can derive a negative start time for
// a component measure — most often NotFound — and Chrome rejects it, which the
// dev overlay then reports as a runtime error even though nothing is broken.
// Upstream: vercel/next.js#86060 is still open, and the Next-side fix (#88688)
// was closed in favour of a React fix that has not landed, so there is no version
// to upgrade to yet. Remove this file once it does.
//
// Deliberately narrow: only this one message is swallowed, every other failure
// still throws, and successful measures are recorded exactly as before.
if (process.env.NODE_ENV === "development" && typeof performance !== "undefined") {
    const measure = performance.measure.bind(performance);
    performance.measure = function (...args: Parameters<Performance["measure"]>) {
        try {
            return measure(...args);
        } catch (error) {
            if (error instanceof Error && /negative time stamp/.test(error.message)) {
                return undefined as unknown as PerformanceMeasure;
            }
            throw error;
        }
    };
}
