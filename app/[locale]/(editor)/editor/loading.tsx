import { RecorderBrand } from "@/components/ui/RecorderBrand";

export default function Loading() {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#f5f6f8]/86 backdrop-blur-3xl saturate-150 animate-fade-in">
      
      <div className="absolute inset-0 overflow-hidden pointer-events-none z-0 opacity-60 select-none">
        <div className="absolute -top-1/4 -left-1/4 size-[600px] rounded-full bg-gradient-to-br from-blue-200/60 to-blue-50/0 blur-[140px] animate-[spin_50s_linear_infinite]" />
        <div className="absolute -bottom-1/4 -right-1/4 size-[700px] rounded-full bg-gradient-to-tl from-slate-200/60 to-white/0 blur-[160px] animate-[spin_80s_linear_infinite_reverse]" />
      </div>

      <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0 overflow-hidden select-none">
        <div className="absolute size-[1200px] rounded-full bg-radial from-blue-200/30 via-slate-100/10 to-transparent blur-[200px] transform-gpu" />
        
        <div className="absolute size-[800px] rounded-full bg-radial from-blue-100/30 via-slate-100/10 to-transparent blur-[140px] transform-gpu" />
      </div>

      <div className="relative flex items-center justify-center z-10 scale-95 animate-[pulse_6s_ease-in-out_infinite]">
        
        <div className="absolute size-36 rounded-full bg-blue-300/20 blur-2xl pointer-events-none" />

        <RecorderBrand compact className="relative scale-150" />
      </div>
    </div>
  );
}
