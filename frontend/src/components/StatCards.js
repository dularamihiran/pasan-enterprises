// Row of summary cards. cards: [{ title, value, icon, gradient }]
const StatCards = ({ cards }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
    {cards.map(({ title, value, icon: Icon, gradient }) => (
      <div key={title} className="bg-white rounded-2xl shadow-lg hover:shadow-xl transition-all duration-300 p-4 sm:p-5 border border-slate-200">
        <div className="flex items-center justify-between gap-3">
          <p className="text-slate-600 text-xs sm:text-sm font-medium">{title}</p>
          <div className={`p-2 rounded-xl bg-gradient-to-r flex-shrink-0 ${gradient}`}>
            <Icon className="w-5 h-5 text-white" />
          </div>
        </div>
        <p className="text-xl xl:text-lg 2xl:text-xl font-bold text-slate-800 mt-2">{value}</p>
      </div>
    ))}
  </div>
);

export default StatCards;
