import { City, Country } from 'country-state-city';

const citiesByCountry = new Map<string, string[]>();

export async function GET(
    _request: Request,
    { params }: { params: Promise<{ iso: string }> },
): Promise<Response> {
    const { iso } = await params;

    if (!Country.getCountryByCode(iso)) {
        return new Response(null, { status: 404 });
    }

    let names = citiesByCountry.get(iso);

    if (!names) {
        const cities = City.getCitiesOfCountry(iso) ?? [];

        names = [...new Set(cities.map(city => city.name))].sort((a, b) =>
            a.localeCompare(b, 'en'),
        );
        citiesByCountry.set(iso, names);
    }

    return Response.json(names);
}
