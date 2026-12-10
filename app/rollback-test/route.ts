const SERVICE_UNAVAILABLE = 503;

// Temporary endpoint used only for the production rollback experiment.
export const GET = (): Response =>
    new Response('Intentional rollback health check failure', {
        status: SERVICE_UNAVAILABLE,
    });
