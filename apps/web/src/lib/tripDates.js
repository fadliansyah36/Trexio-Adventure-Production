/**
 * Helper utility for robust trip departure date resolution & formatting.
 * Returns only departure dates and seat availability actually supplied by the database.
 */

export function resolveTripDates(tripData) {
  if (!tripData) return [];

  let dates = [];
  if (Array.isArray(tripData.available_dates) && tripData.available_dates.length > 0) {
    dates = tripData.available_dates;
  } else if (Array.isArray(tripData.departure_dates) && tripData.departure_dates.length > 0) {
    dates = tripData.departure_dates;
  } else if (typeof tripData.departure_dates === "string" && tripData.departure_dates.trim().length > 0) {
    dates = tripData.departure_dates.split(",").map((s) => s.trim()).filter(Boolean);
  }

  const monthNames = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
  ];
  const shortMonths = [
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Ags", "Sep", "Okt", "Nov", "Des"
  ];

  // Standardize existing dates
  let normalized = dates.map((d, idx) => {
    if (typeof d === "object" && d !== null) {
      const dateVal = d.date || "";
      let label = d.label;
      if (!label && dateVal) {
        try {
          const dt = new Date(dateVal);
          if (!isNaN(dt.getTime())) {
            label = `Batch ${idx + 1} (${dt.getDate()} ${shortMonths[dt.getMonth()]})`;
          }
        } catch (_) {}
      }
      return {
        date: dateVal,
        label: label || `Batch ${idx + 1}`,
        seats_left: d.seats_left !== undefined ? d.seats_left : null,
        status: d.status || (d.seats_left === 0 ? "full" : "unknown"),
      };
    }

    const dateStr = String(d).trim();
    let label = `Batch ${idx + 1}`;
    try {
      const dt = new Date(dateStr);
      if (!isNaN(dt.getTime())) {
        label = `Batch ${idx + 1} (${dt.getDate()} ${shortMonths[dt.getMonth()]})`;
      }
    } catch (_) {}

    return {
      date: dateStr,
      label,
      seats_left: null,
      status: "unknown",
    };
  }).filter((item) => item.date);

  return normalized;
}

export function formatDateIndo(dateStr) {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const days = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
    const months = [
      "Januari", "Februari", "Maret", "April", "Mei", "Juni",
      "Juli", "Agustus", "September", "Oktober", "November", "Desember"
    ];
    return `${days[d.getDay()]}, ${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
  } catch (_) {
    return dateStr;
  }
}
