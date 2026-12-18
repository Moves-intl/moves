import { useQuery } from "@tanstack/react-query";
import { Phone } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

// Shown when no counsellor is set up in Admin > Team, or it can't be loaded.
const FALLBACK = {
  name: "Anjan Sharma",
  designation: "Counselor",
  phone: "986-2420485",
  profile_image_url: "/team/Anjan_Sharma.jpeg",
};

export default function StickyProfileComponent() {
  // First active staff member with display order 3 (counselor, as in MovesTeam) and a phone.
  const { data, isLoading } = useQuery({
    queryKey: ["sticky-counselor"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("staff_members")
        .select("name, designation, phone, profile_image_url")
        .eq("is_active", true)
        .eq("display_order", 3)
        .neq("phone", "")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
  const counselor = data ?? FALLBACK;

  return (
    <>
      {/* Sticky Profile Component */}
      <div className="py-10"></div>
      <div className="sticky top-16 z-40 bg-white max-w-7xl  mx-auto border-b-1 rounded-lg shadow-[0_20px_30px_0_rgba(0,0,0,0.04)]  border-gray-200 px-4 py-3  ">
        <div className={`flex flex-col sm:flex-row sm:justify-between gap-4 items-center justify-between mx-12 ${isLoading ? "invisible" : ""}`}>
          {/* Left side - Profile info */}
          <div className="flex items-center space-x-3 lg:px-[60px] lg:py-[16px]">
            {/* Profile Image */}
            <div className="w-[80px] h-[80px] rounded-full overflow-hidden bg-gray-300">
              {counselor.profile_image_url ? (
                <img
                  src={counselor.profile_image_url}
                  alt={counselor.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="flex h-full w-full items-center justify-center text-2xl font-semibold text-gray-600">
                  {counselor.name.charAt(0)}
                </span>
              )}
            </div>

            {/* Name and supporting text */}
            <div>
              <h2 className="text-sm mb-0 md:text-base font-medium text-black">
                {counselor.name}
              </h2>
              <p className="text-sm mb-0 text-gray-500">{counselor.designation}</p>
            </div>
          </div>

          {/* Right side - Phone button */}
          <a href={`tel:${(counselor.phone ?? "").replace(/[^+\d]/g, "")}`}>
            <button className="flex items-center space-x-1 md:space-x-2 bg-orange-100 hover:bg-orange-200 text-orange-600 px-4 py-2 rounded-lg transition-colors">
              <Phone size={18} />
              <span className="font-medium">{counselor.phone}</span>
            </button>
          </a>
        </div>
      </div>
    </>
  );
}
