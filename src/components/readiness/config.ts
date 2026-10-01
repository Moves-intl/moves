// Contact details used by the readiness check — the one place to change them.
export const BRAND = {
  name: "MOVES International",
  email: "info@movesinternational.com.np",
  phones: [{ label: "+977-9768991102", tel: "+9779768991102" }],
  whatsapp: "9779768991102", // international format, digits only
  callbackHours: 12,
};

export const waLink = (text: string) => `https://wa.me/${BRAND.whatsapp}?text=${encodeURIComponent(text)}`;
