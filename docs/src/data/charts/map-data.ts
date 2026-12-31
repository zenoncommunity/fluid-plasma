export interface Place {
  country: string;
  city: string;
  latitude: number;
  longitude: number;
  count: number;
  versions: Record<string, number>;
}

export interface MapData {
  places: Place[];
}

export const NODE_VERSIONS = ["0.0.8", "0.0.7", "0.0.6"];

const place = (
  country: string,
  city: string,
  latitude: number,
  longitude: number,
  split: number[],
): Place => ({
  country,
  city,
  latitude,
  longitude,
  count: split.reduce((sum, value) => sum + value, 0),
  versions: Object.fromEntries(
    split.flatMap((value, i) => (value ? [[NODE_VERSIONS[i], value]] : [])),
  ),
});

export const nodePlaces: MapData = {
  places: [
    place("DE", "Frankfurt", 50.11, 8.68, [12, 4, 1]),
    place("DE", "Nuremberg", 49.45, 11.08, [4, 2]),
    place("US", "Ashburn", 39.04, -77.49, [8, 2, 1]),
    place("US", "Hillsboro", 45.52, -122.99, [3, 2]),
    place("US", "Dallas", 32.78, -96.8, [0, 1]),
    place("FI", "Helsinki", 60.17, 24.94, [7, 2]),
    place("NL", "Amsterdam", 52.37, 4.9, [6, 1, 1]),
    place("GB", "London", 51.51, -0.13, [4, 2]),
    place("SG", "Singapore", 1.35, 103.82, [4, 1, 1]),
    place("FR", "Strasbourg", 48.57, 7.75, [4, 1]),
    place("FR", "Paris", 48.86, 2.35, [3, 0, 1]),
    place("CA", "Montreal", 45.5, -73.57, [3, 1]),
    place("PL", "Warsaw", 52.23, 21.01, [2, 1]),
    place("JP", "Tokyo", 35.68, 139.69, [2, 1]),
    place("AU", "Sydney", -33.87, 151.21, [1, 1]),
    place("BR", "São Paulo", -23.55, -46.63, [1]),
    place("IN", "Mumbai", 19.08, 72.88, [0, 0, 1]),
    place("ZA", "Johannesburg", -26.2, 28.05, [1]),
    place("PT", "Lisbon", 38.72, -9.14, []),
  ],
};

const nudge = (data: MapData, step: 1 | -1): MapData => ({
  places: data.places.map((item) => {
    if (item.city !== "Lisbon") return item;
    const count = Math.max(0, item.count + step);
    return { ...item, count, versions: count ? { [NODE_VERSIONS[0]]: count } : {} };
  }),
});

export const addNode = (data: MapData): MapData => nudge(data, 1);
export const removeNode = (data: MapData): MapData => nudge(data, -1);
