const SERVICE_UNAVAILABLE = 503;

// Temporary endpoint used only for the development rollback experiment.
export const GET = (): Response =>
    new Response('Intentional rollback health check failure', {
        status: SERVICE_UNAVAILABLE,
    });
