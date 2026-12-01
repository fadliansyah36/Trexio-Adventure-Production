import { api } from "@/lib/api";

function listPayload(data) {
  if (Array.isArray(data)) return { items: data, total: data.length, page: 1, limit: data.length };
  if (!data || !Array.isArray(data.items)) {
    throw new Error("Invalid marketplace list response from API");
  }
  return {
    items: data.items,
    total: Number.isFinite(Number(data.total)) ? Number(data.total) : data.items.length,
    page: Number.isFinite(Number(data.page)) ? Number(data.page) : 1,
    limit: Number.isFinite(Number(data.limit)) ? Number(data.limit) : data.items.length,
  };
}

export const marketplaceService = {
  async listTrips(params = {}) {
    const res = await api.get("/trips", { params });
    return listPayload(res.data);
  },
  async listFeatured(limit = 6) {
    const res = await api.get("/trips/featured", { params: { limit } });
    if (Array.isArray(res.data)) return res.data;
    if (Array.isArray(res.data?.items)) return res.data.items;
    throw new Error("Invalid featured marketplace response from API");
  },
  async getTrip(id) {
    if (!id) throw new Error("Trip id is required");
    const res = await api.get("/trips/" + encodeURIComponent(id));
    if (!res.data || typeof res.data !== "object" || Array.isArray(res.data) || !res.data.id) {
      throw new Error("Invalid trip detail response from API");
    }
    return res.data;
  },
  async listCategory(slug, params = {}) {
    const res = await api.get("/categories/" + encodeURIComponent(slug), { params });
    if (!res.data || !Array.isArray(res.data.items)) {
      throw new Error("Invalid category response from API");
    }
    return res.data;
  },
};

export default marketplaceService;
