/**
 * Trexio Marketplace & Discovery route module.
 *
 * Mission 09C Phase 5C:
 * - owns public marketplace/catalog/discovery HTTP routes
 * - receives runtime state/services from the API composition root
 * - does not own persistence or database access
 * - preserves existing endpoint contracts and compatibility aliases
 */
function registerMarketplaceRoutes({
  api,
  app,
  trips,
  rentals,
  vendors,
  reviews,
  bookings,
  wishlists,
  destinations,
  category_items,
  enrichTripWithVendor,
  aiSmartSearchService,
  authLimiter,
  marketplaceService,
  getUserRoles,
}) {
  function getMarketplaceTenantContext(req) {
    if (!req.user) return { publicOnly: true };
    const roles = typeof getUserRoles === 'function' ? getUserRoles(req.user) : [req.user.role];
    const isGlobal = roles.includes('super_admin') || roles.includes('admin');
    if (isGlobal) return { global: true };
    if (!req.user.tenant_id) {
      const error = new Error('Authenticated tenant-scoped user has no tenant_id');
      error.code = 'TENANT_CONTEXT_REQUIRED';
      throw error;
    }
    return { tenantId: String(req.user.tenant_id) };
  }

  api.get('/categories/:slug', async (req, res) => {
    try {
      const slug = String(req.params.slug || '').trim().toLowerCase();
      if (!slug) return res.status(400).json({ success: false, error: 'Category is required' });
      const tenantContext = getMarketplaceTenantContext(req);
      const result = await marketplaceService.listTrips({
        category: slug, limit: req.query.limit || 100, page: req.query.page || 1,
      }, tenantContext);
      const items = await Promise.all(result.items.map(async (trip) => {
        const enriched = await marketplaceService.enrichTripWithVendor(trip, tenantContext);
        return {
          id: enriched.id,
          title: enriched.title,
          category: enriched.category,
          provider: enriched.vendor_name || null,
          vendor_verified: enriched.vendor_verified === true,
          location: enriched.destination || enriched.mountain || null,
          price: enriched.price,
          price_unit: enriched.price_unit || null,
          rating: enriched.rating ?? null,
          reviews_count: enriched.reviews_count ?? null,
          badge: enriched.badge || null,
          image: enriched.cover_image || enriched.images?.[0] || null,
          description: enriched.description || null,
          specs: Array.isArray(enriched.specs) ? enriched.specs : [],
          trip_id: enriched.id,
          vendor_id: enriched.vendor_id || null,
          unit_stock: enriched.unit_stock ?? null,
          condition: enriched.condition || null,
          pickup_point: enriched.pickup_point || null,
          vehicle_type: enriched.vehicle_type || null,
          license: enriched.license || null,
          available_dates: Array.isArray(enriched.available_dates) ? enriched.available_dates : [],
          departure_dates: Array.isArray(enriched.departure_dates) ? enriched.departure_dates : [],
        };
      }));
      return res.json({ slug, count: result.total, items });
    } catch (err) {
      console.error('[API /categories/:slug Error]', err.message);
      return res.status(err.code === 'TENANT_CONTEXT_REQUIRED' ? 403 : 503).json({
        success: false,
        error: err.code === 'TENANT_CONTEXT_REQUIRED' ? 'Tenant context is required' : 'Category data service unavailable',
      });
    }
  });

  api.get('/destinations', (req, res) => {
    try {
      return res.json(destinations);
    } catch (err) {
      console.error('[API /destinations Error]', err.message);
      return res.status(503).json({ success: false, error: 'Destination data service unavailable' });
    }
  });

  api.get('/trips', async (req, res) => {
    try {
      const { q, category, region, difficulty, min_price, max_price, sort, limit, page } = req.query;
      const tenantContext = getMarketplaceTenantContext(req);
      const result = await marketplaceService.listTrips({
        q, category, region, difficulty, min_price, max_price, sort, limit, page,
      }, tenantContext);
      const items = await Promise.all(result.items.map((trip) =>
        marketplaceService.enrichTripWithVendor(trip, tenantContext)
      ));
      return res.json({ ...result, items });
    } catch (err) {
      console.error('[API /trips Error]', err.message);
      return res.status(err.code === 'TENANT_CONTEXT_REQUIRED' ? 403 : 503).json({
        success: false,
        error: err.code === 'TENANT_CONTEXT_REQUIRED' ? 'Tenant context is required' : 'Marketplace data service unavailable',
      });
    }
  });

  api.get('/trips/featured', async (req, res) => {
    try {
      const tenantContext = getMarketplaceTenantContext(req);
      const featured = await marketplaceService.listFeatured(req.query.limit || 6, tenantContext);
      const items = await Promise.all(featured.map((trip) =>
        marketplaceService.enrichTripWithVendor(trip, tenantContext)
      ));
      return res.json(items);
    } catch (err) {
      console.error('[API /trips/featured Error]', err.message);
      return res.status(err.code === 'TENANT_CONTEXT_REQUIRED' ? 403 : 503).json({
        success: false,
        error: err.code === 'TENANT_CONTEXT_REQUIRED' ? 'Tenant context is required' : 'Marketplace data service unavailable',
      });
    }
  });

  api.get('/search/suggestions', async (req, res) => {
    try {
      const q = (req.query.q || '').trim();
      const suggestions = await aiSmartSearchService.searchMultiCategory({
        query: q,
        dbStores: { trips, rentals, vendors },
      });
      res.json(suggestions);
    } catch (err) {
      console.error('[API /search/suggestions Error]', err.message);
      res.status(503).json({ success: false, error: 'Search suggestion service unavailable' });
    }
  });

  const handleSmartSearchPost = async (req, res) => {
    try {
      const dbStores = { trips, rentals, vendors, reviews, bookings, wishlists };
      const searchRes = await aiSmartSearchService.search({
        ...req.body,
        user: req.user || null,
        dbStores,
      });
      res.json(searchRes);
    } catch (err) {
      console.error('[API /search/smart Error]', err.message);
      res.status(500).json({ success: false, error: 'Terjadi kesalahan internal. Silakan coba lagi nanti.' });
    }
  };

  const handleSmartSearchGet = async (req, res) => {
    try {
      const dbStores = { trips, rentals, vendors, reviews, bookings, wishlists };
      const { q, category, region, difficulty, min_price, max_price, sort, limit, page } = req.query;
      const searchRes = await aiSmartSearchService.search({
        query: q || '',
        category,
        region,
        difficulty,
        min_price,
        max_price,
        sort,
        limit: limit ? Number(limit) : 50,
        page: page ? Number(page) : 1,
        user: req.user || null,
        dbStores,
      });
      res.json(searchRes);
    } catch (err) {
      console.error('[API GET /search/smart Error]', err.message);
      res.status(500).json({ success: false, error: 'Terjadi kesalahan internal. Silakan coba lagi nanti.' });
    }
  };

  const handleSearchDiscoveryPost = async (req, res) => {
    try {
      const rawQuery = req.body?.query || req.body?.prompt || req.body?.q;
      if (!rawQuery || typeof rawQuery !== 'string' || !rawQuery.trim()) {
        return res.status(400).json({ ok: false, error: 'Kueri pencarian AI Discovery wajib diisi.' });
      }

      const cleanQuery = rawQuery.trim().replace(/[\<\>]/g, '').slice(0, 500);
      if (cleanQuery.length < 2) {
        return res.status(400).json({ ok: false, error: 'Kueri pencarian minimal 2 karakter.' });
      }

      const dbStores = { trips, rentals, vendors, reviews, bookings, wishlists };
      const discoveryRes = await aiSmartSearchService.discoverTrips({
        userQuery: cleanQuery,
        user: req.user || null,
        dbStores,
      });
      res.json(discoveryRes);
    } catch (err) {
      console.error('[API /search/discovery Error]', err.message);
      res.status(500).json({ ok: false, error: 'Terjadi kesalahan sistem saat memproses AI Trip Discovery.' });
    }
  };

  api.post('/search/smart', handleSmartSearchPost);
  api.get('/search/smart', handleSmartSearchGet);
  api.post('/search/discovery', authLimiter, handleSearchDiscoveryPost);

  // Compatibility aliases retained for existing direct /api callers.
  app.post('/api/search/smart', handleSmartSearchPost);
  app.get('/api/search/smart', handleSmartSearchGet);
  app.post('/api/search/discovery', authLimiter, handleSearchDiscoveryPost);
  app.post('/search/discovery', authLimiter, handleSearchDiscoveryPost);

  api.get('/trips/:trip_id', async (req, res) => {
    try {
      const tenantContext = getMarketplaceTenantContext(req);
      const trip = await marketplaceService.findTrip(req.params.trip_id, tenantContext);
      if (!trip) return res.status(404).json({ detail: 'Trip atau Produk tidak ditemukan' });
      res.json(await marketplaceService.enrichTripWithVendor(trip, tenantContext));
    } catch (err) {
      console.error('[API /trips/:trip_id Error]', err.message);
      res.status(503).json({ success: false, error: 'Marketplace data service unavailable' });
    }
  });
}

module.exports = registerMarketplaceRoutes;
