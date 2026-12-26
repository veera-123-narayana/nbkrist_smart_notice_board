import React from "react";
import { NbkristLogo } from "../../components/NbkristLogo";
import { ArrowLeft, Monitor } from "lucide-react";

const NotFound: React.FC = () => {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-6 text-center">
      <div className="w-full max-w-md bg-slate-900/90 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-2xl flex flex-col items-center">
        <NbkristLogo size={60} className="mb-4" />
        <h1 className="text-xl sm:text-2xl font-black text-white uppercase tracking-wide font-serif mb-1">
          N.B.K.R. Institute of Science & Technology
        </h1>
        <p className="text-xs text-amber-400 font-mono uppercase tracking-wider mb-6">
          Smart Digital Notice Board System
        </p>

        <div className="w-12 h-12 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-indigo-400 mb-3">
          <Monitor className="w-6 h-6" />
        </div>

        <h2 className="text-base font-bold text-slate-200 mb-2">
          Notice or Circular Directory
        </h2>
        <p className="text-xs text-slate-400 leading-relaxed mb-6">
          The requested page or document reference could not be found. You can return to the main board to browse all live circulars, exam schedules, and department announcements.
        </p>

        <div className="w-full flex flex-col gap-2.5">
          <a
            href="/"
            className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 shadow-lg transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Go to College Notice Board
          </a>
          <a
            href="/?mode=kiosk"
            className="w-full py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold rounded-xl text-xs flex items-center justify-center gap-2 transition-colors border border-slate-700"
          >
            <Monitor className="w-4 h-4" />
            Full Screen TV Display Mode
          </a>
        </div>
      </div>
    </div>
  );
};

export default NotFound;
