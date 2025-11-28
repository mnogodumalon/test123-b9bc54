import { useEffect, useState } from 'react';
import type { Workout, Ernaehrung, WorkoutLog, Ziel, Koerperdaten, Uebung } from '@/types/gym';
import { LivingAppsService, extractRecordId } from '@/services/livingAppsService';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  TrendingUp,
  TrendingDown,
  Activity,
  Apple,
  Target,
  Scale,
  Dumbbell,
  Calendar,
  Flame,
  Award,
  Heart
} from 'lucide-react';
import { format, subDays, startOfWeek, endOfWeek, isWithinInterval } from 'date-fns';
import { de } from 'date-fns/locale';
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';

interface Stats {
  workoutsThisWeek: number;
  workoutsLastWeek: number;
  caloriesTotal: number;
  proteinTotal: number;
  currentWeight?: number;
  weightChange?: number;
  totalVolume: number;
}

export default function Dashboard() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<Stats>({
    workoutsThisWeek: 0,
    workoutsLastWeek: 0,
    caloriesTotal: 0,
    proteinTotal: 0,
    totalVolume: 0,
  });

  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [ernaehrung, setErnaehrung] = useState<Ernaehrung[]>([]);
  const [ziele, setZiele] = useState<Ziel[]>([]);
  const [uebungen, setUebungen] = useState<Uebung[]>([]);

  const [weeklyCaloriesData, setWeeklyCaloriesData] = useState<any[]>([]);
  const [workoutTypeData, setWorkoutTypeData] = useState<any[]>([]);
  const [weightProgressData, setWeightProgressData] = useState<any[]>([]);
  const [topExercisesData, setTopExercisesData] = useState<any[]>([]);

  const activeGoal = ziele.find(z => z.fields.status === 'aktiv');

  const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884d8', '#82ca9d', '#ffc658', '#ff7c7c'];

  useEffect(() => {
    loadDashboardData();
  }, []);

  async function loadDashboardData() {
    try {
      setLoading(true);
      setError(null);

      // Load all data in parallel
      const [
        workoutsData,
        ernaehrungData,
        workoutLogsData,
        zieleData,
        koerperdatenData,
        uebungenData
      ] = await Promise.all([
        LivingAppsService.getWorkouts(),
        LivingAppsService.getErnaehrung(),
        LivingAppsService.getWorkoutLogs(),
        LivingAppsService.getZiele(),
        LivingAppsService.getKoerperdaten(),
        LivingAppsService.getUebungen()
      ]);

      setWorkouts(workoutsData);
      setErnaehrung(ernaehrungData);
      setZiele(zieleData);
      setUebungen(uebungenData);

      calculateStats(workoutsData, ernaehrungData, workoutLogsData, koerperdatenData);
      prepareChartData(workoutsData, ernaehrungData, workoutLogsData, koerperdatenData, uebungenData);

    } catch (err) {
      console.error('Error loading dashboard data:', err);
      setError('Fehler beim Laden der Dashboard-Daten. Bitte versuchen Sie es später erneut.');
    } finally {
      setLoading(false);
    }
  }

  function calculateStats(
    workoutsData: Workout[],
    ernaehrungData: Ernaehrung[],
    workoutLogsData: WorkoutLog[],
    koerperdatenData: Koerperdaten[]
  ) {
    const now = new Date();
    const thisWeekStart = startOfWeek(now, { weekStartsOn: 1 });
    const thisWeekEnd = endOfWeek(now, { weekStartsOn: 1 });
    const lastWeekStart = startOfWeek(subDays(now, 7), { weekStartsOn: 1 });
    const lastWeekEnd = endOfWeek(subDays(now, 7), { weekStartsOn: 1 });
    const todayStr = format(now, 'yyyy-MM-dd');

    // Filter actual training workouts (not rest days)
    const realWorkouts = workoutsData.filter(w => !w.fields.rest_day);

    // Workouts this week vs last week
    const workoutsThisWeek = realWorkouts.filter(w => {
      const date = new Date(w.fields.datum);
      return isWithinInterval(date, { start: thisWeekStart, end: thisWeekEnd });
    }).length;

    const workoutsLastWeek = realWorkouts.filter(w => {
      const date = new Date(w.fields.datum);
      return isWithinInterval(date, { start: lastWeekStart, end: lastWeekEnd });
    }).length;

    // Today's nutrition totals
    const todaysMeals = ernaehrungData.filter(e => e.fields.datum === todayStr);
    const caloriesTotal = todaysMeals.reduce((sum, m) => sum + (m.fields.kalorien || 0), 0);
    const proteinTotal = todaysMeals.reduce((sum, m) => sum + (m.fields.protein || 0), 0);

    // Weight progress
    const sortedWeights = [...koerperdatenData]
      .filter(k => k.fields.gewicht_kg)
      .sort((a, b) => new Date(b.fields.datum).getTime() - new Date(a.fields.datum).getTime());

    const currentWeight = sortedWeights[0]?.fields.gewicht_kg;
    const previousWeight = sortedWeights[1]?.fields.gewicht_kg;
    const weightChange = currentWeight && previousWeight ? currentWeight - previousWeight : undefined;

    // Total volume (kg lifted)
    const totalVolume = workoutLogsData.reduce((sum, log) => {
      return sum + (log.fields.gewicht * log.fields.wiederholungen);
    }, 0);

    setStats({
      workoutsThisWeek,
      workoutsLastWeek,
      caloriesTotal,
      proteinTotal,
      currentWeight,
      weightChange,
      totalVolume
    });
  }

  function prepareChartData(
    workoutsData: Workout[],
    ernaehrungData: Ernaehrung[],
    workoutLogsData: WorkoutLog[],
    koerperdatenData: Koerperdaten[],
    uebungenData: Uebung[]
  ) {
    // 1. Weekly calories chart (last 7 days)
    const last7Days = Array.from({ length: 7 }, (_, i) => {
      const date = subDays(new Date(), 6 - i);
      const dateStr = format(date, 'yyyy-MM-dd');
      const dayMeals = ernaehrungData.filter(e => e.fields.datum === dateStr);
      const calories = dayMeals.reduce((sum, m) => sum + (m.fields.kalorien || 0), 0);
      const protein = dayMeals.reduce((sum, m) => sum + (m.fields.protein || 0), 0);

      return {
        date: format(date, 'EEE', { locale: de }),
        calories,
        protein
      };
    });
    setWeeklyCaloriesData(last7Days);

    // 2. Workout types distribution
    const realWorkouts = workoutsData.filter(w => !w.fields.rest_day);
    const typeCounts: Record<string, number> = {};
    realWorkouts.forEach(w => {
      const typ = w.fields.typ;
      typeCounts[typ] = (typeCounts[typ] || 0) + 1;
    });

    const typeLabels: Record<string, string> = {
      push: 'Push',
      pull: 'Pull',
      beine: 'Beine',
      ganzkoerper: 'Ganzkörper',
      oberkoerper: 'Oberkörper',
      unterkoerper: 'Unterkörper',
      cardio: 'Cardio',
      sonstiges: 'Sonstiges'
    };

    const workoutTypeChartData = Object.entries(typeCounts).map(([typ, count]) => ({
      name: typeLabels[typ] || typ,
      value: count
    }));
    setWorkoutTypeData(workoutTypeChartData);

    // 3. Weight progress (last 30 days)
    const last30DaysWeights = koerperdatenData
      .filter(k => k.fields.gewicht_kg)
      .filter(k => {
        const date = new Date(k.fields.datum);
        const thirtyDaysAgo = subDays(new Date(), 30);
        return date >= thirtyDaysAgo;
      })
      .sort((a, b) => new Date(a.fields.datum).getTime() - new Date(b.fields.datum).getTime())
      .map(k => ({
        date: format(new Date(k.fields.datum), 'dd.MM', { locale: de }),
        gewicht: k.fields.gewicht_kg || 0
      }));
    setWeightProgressData(last30DaysWeights);

    // 4. Top exercises by volume
    const exerciseVolume: Record<string, number> = {};
    const exerciseNames: Record<string, string> = {};

    workoutLogsData.forEach(log => {
      const uebungId = extractRecordId(log.fields.uebung);
      if (!uebungId) return;

      const volume = log.fields.gewicht * log.fields.wiederholungen;
      exerciseVolume[uebungId] = (exerciseVolume[uebungId] || 0) + volume;

      if (!exerciseNames[uebungId]) {
        const uebung = uebungenData.find(u => u.record_id === uebungId);
        if (uebung) {
          exerciseNames[uebungId] = uebung.fields.name;
        }
      }
    });

    const topExercises = Object.entries(exerciseVolume)
      .map(([id, volume]) => ({
        name: exerciseNames[id] || 'Unbekannt',
        volume: Math.round(volume)
      }))
      .sort((a, b) => b.volume - a.volume)
      .slice(0, 5);

    setTopExercisesData(topExercises);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Lade Dashboard...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle className="text-red-600">Fehler</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-gray-700 mb-4">{error}</p>
            <Button onClick={loadDashboardData}>Erneut versuchen</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 p-4 md:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl md:text-4xl font-bold text-gray-900">
              Fitness & Ernährungs-Tracker
            </h1>
            <p className="text-gray-600 mt-1">
              {format(new Date(), 'PPPP', { locale: de })}
            </p>
          </div>
          <Button
            size="lg"
            className="bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700"
            onClick={loadDashboardData}
          >
            <Activity className="mr-2 h-5 w-5" />
            Aktualisieren
          </Button>
        </div>

        {/* Active Goal Banner */}
        {activeGoal && (
          <Card className="bg-gradient-to-r from-blue-500 to-purple-600 text-white border-0">
            <CardHeader>
              <CardTitle className="flex items-center text-white">
                <Target className="mr-2 h-6 w-6" />
                Aktives Ziel
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {activeGoal.fields.taeglich_kalorien && (
                  <div>
                    <p className="text-blue-100 text-sm">Tägliche Kalorien</p>
                    <p className="text-2xl font-bold">{activeGoal.fields.taeglich_kalorien} kcal</p>
                  </div>
                )}
                {activeGoal.fields.taeglich_protein && (
                  <div>
                    <p className="text-blue-100 text-sm">Tägliches Protein</p>
                    <p className="text-2xl font-bold">{activeGoal.fields.taeglich_protein}g</p>
                  </div>
                )}
                {activeGoal.fields.trainingstage_pro_woche && (
                  <div>
                    <p className="text-blue-100 text-sm">Training/Woche</p>
                    <p className="text-2xl font-bold">{activeGoal.fields.trainingstage_pro_woche}x</p>
                  </div>
                )}
                {activeGoal.fields.schlaf_ziel_stunden && (
                  <div>
                    <p className="text-blue-100 text-sm">Schlaf-Ziel</p>
                    <p className="text-2xl font-bold">{activeGoal.fields.schlaf_ziel_stunden}h</p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Workouts This Week */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Workouts diese Woche</CardTitle>
              <Dumbbell className="h-4 w-4 text-blue-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.workoutsThisWeek}</div>
              <p className="text-xs text-muted-foreground flex items-center mt-1">
                {stats.workoutsThisWeek > stats.workoutsLastWeek ? (
                  <>
                    <TrendingUp className="h-3 w-3 mr-1 text-green-600" />
                    <span className="text-green-600">
                      +{stats.workoutsThisWeek - stats.workoutsLastWeek} vs. letzte Woche
                    </span>
                  </>
                ) : stats.workoutsThisWeek < stats.workoutsLastWeek ? (
                  <>
                    <TrendingDown className="h-3 w-3 mr-1 text-red-600" />
                    <span className="text-red-600">
                      {stats.workoutsThisWeek - stats.workoutsLastWeek} vs. letzte Woche
                    </span>
                  </>
                ) : (
                  <span className="text-gray-600">Keine Änderung vs. letzte Woche</span>
                )}
              </p>
            </CardContent>
          </Card>

          {/* Today's Calories */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Kalorien heute</CardTitle>
              <Flame className="h-4 w-4 text-orange-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{Math.round(stats.caloriesTotal)}</div>
              {activeGoal?.fields.taeglich_kalorien && (
                <p className="text-xs text-muted-foreground mt-1">
                  Ziel: {activeGoal.fields.taeglich_kalorien} kcal
                  <span className={`ml-2 ${stats.caloriesTotal >= activeGoal.fields.taeglich_kalorien ? 'text-green-600' : 'text-orange-600'}`}>
                    ({Math.round((stats.caloriesTotal / activeGoal.fields.taeglich_kalorien) * 100)}%)
                  </span>
                </p>
              )}
            </CardContent>
          </Card>

          {/* Today's Protein */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Protein heute</CardTitle>
              <Apple className="h-4 w-4 text-green-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{Math.round(stats.proteinTotal)}g</div>
              {activeGoal?.fields.taeglich_protein && (
                <p className="text-xs text-muted-foreground mt-1">
                  Ziel: {activeGoal.fields.taeglich_protein}g
                  <span className={`ml-2 ${stats.proteinTotal >= activeGoal.fields.taeglich_protein ? 'text-green-600' : 'text-orange-600'}`}>
                    ({Math.round((stats.proteinTotal / activeGoal.fields.taeglich_protein) * 100)}%)
                  </span>
                </p>
              )}
            </CardContent>
          </Card>

          {/* Current Weight */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Aktuelles Gewicht</CardTitle>
              <Scale className="h-4 w-4 text-purple-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {stats.currentWeight ? `${stats.currentWeight}kg` : 'N/A'}
              </div>
              {stats.weightChange !== undefined && (
                <p className="text-xs text-muted-foreground flex items-center mt-1">
                  {stats.weightChange > 0 ? (
                    <>
                      <TrendingUp className="h-3 w-3 mr-1 text-orange-600" />
                      <span className="text-orange-600">+{stats.weightChange.toFixed(1)}kg</span>
                    </>
                  ) : stats.weightChange < 0 ? (
                    <>
                      <TrendingDown className="h-3 w-3 mr-1 text-green-600" />
                      <span className="text-green-600">{stats.weightChange.toFixed(1)}kg</span>
                    </>
                  ) : (
                    <span className="text-gray-600">Keine Änderung</span>
                  )}
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Charts Row 1 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Weekly Calories Chart */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center">
                <Flame className="mr-2 h-5 w-5 text-orange-600" />
                Kalorien & Protein (7 Tage)
              </CardTitle>
              <CardDescription>Deine Ernährung der letzten Woche</CardDescription>
            </CardHeader>
            <CardContent>
              {weeklyCaloriesData.length > 0 ? (
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={weeklyCaloriesData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" />
                    <YAxis />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="calories" fill="#f97316" name="Kalorien (kcal)" />
                    <Bar dataKey="protein" fill="#10b981" name="Protein (g)" />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[300px] flex items-center justify-center text-gray-500">
                  Keine Ernährungsdaten verfügbar
                </div>
              )}
            </CardContent>
          </Card>

          {/* Workout Types Distribution */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center">
                <Activity className="mr-2 h-5 w-5 text-blue-600" />
                Trainingstypen Verteilung
              </CardTitle>
              <CardDescription>Aufteilung deiner Workouts</CardDescription>
            </CardHeader>
            <CardContent>
              {workoutTypeData.length > 0 ? (
                <ResponsiveContainer width="100%" height={300}>
                  <PieChart>
                    <Pie
                      data={workoutTypeData}
                      cx="50%"
                      cy="50%"
                      labelLine={false}
                      label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                      outerRadius={100}
                      fill="#8884d8"
                      dataKey="value"
                    >
                      {workoutTypeData.map((_entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[300px] flex items-center justify-center text-gray-500">
                  Keine Workout-Daten verfügbar
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Charts Row 2 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Weight Progress */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center">
                <Scale className="mr-2 h-5 w-5 text-purple-600" />
                Gewichtsverlauf (30 Tage)
              </CardTitle>
              <CardDescription>Deine Gewichtsentwicklung</CardDescription>
            </CardHeader>
            <CardContent>
              {weightProgressData.length > 0 ? (
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={weightProgressData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" />
                    <YAxis domain={['dataMin - 2', 'dataMax + 2']} />
                    <Tooltip />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="gewicht"
                      stroke="#8b5cf6"
                      strokeWidth={2}
                      name="Gewicht (kg)"
                      dot={{ fill: '#8b5cf6', r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[300px] flex items-center justify-center text-gray-500">
                  Keine Körperdaten verfügbar
                </div>
              )}
            </CardContent>
          </Card>

          {/* Top Exercises by Volume */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center">
                <Award className="mr-2 h-5 w-5 text-yellow-600" />
                Top 5 Übungen (Volumen)
              </CardTitle>
              <CardDescription>Nach bewegtem Gewicht (kg × Wiederholungen)</CardDescription>
            </CardHeader>
            <CardContent>
              {topExercisesData.length > 0 ? (
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={topExercisesData} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis type="number" />
                    <YAxis dataKey="name" type="category" width={120} />
                    <Tooltip />
                    <Bar dataKey="volume" fill="#3b82f6" name="Volumen (kg)" />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[300px] flex items-center justify-center text-gray-500">
                  Keine Workout-Logs verfügbar
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Recent Activity */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Recent Workouts */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span className="flex items-center">
                  <Calendar className="mr-2 h-5 w-5 text-blue-600" />
                  Letzte Workouts
                </span>
                <Badge variant="secondary">{workouts.length} gesamt</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {workouts
                  .sort((a, b) => new Date(b.fields.datum).getTime() - new Date(a.fields.datum).getTime())
                  .slice(0, 5)
                  .map((workout) => (
                    <div
                      key={workout.record_id}
                      className="flex items-center justify-between p-3 rounded-lg bg-gray-50 hover:bg-gray-100 transition"
                    >
                      <div className="flex items-center space-x-3">
                        {workout.fields.rest_day ? (
                          <Heart className="h-5 w-5 text-red-500" />
                        ) : (
                          <Dumbbell className="h-5 w-5 text-blue-500" />
                        )}
                        <div>
                          <p className="font-medium">
                            {workout.fields.rest_day ? 'Ruhetag' : workout.fields.typ.charAt(0).toUpperCase() + workout.fields.typ.slice(1)}
                          </p>
                          <p className="text-sm text-gray-500">
                            {format(new Date(workout.fields.datum), 'dd.MM.yyyy', { locale: de })}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        {!workout.fields.rest_day && (
                          <>
                            <p className="text-sm font-medium">{workout.fields.dauer_minuten} min</p>
                            <Badge
                              variant={
                                workout.fields.stimmung === 'brutal' ? 'default' :
                                workout.fields.stimmung === 'gut' ? 'secondary' :
                                'outline'
                              }
                              className="mt-1"
                            >
                              {workout.fields.stimmung}
                            </Badge>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                {workouts.length === 0 && (
                  <div className="text-center py-8 text-gray-500">
                    Noch keine Workouts erfasst
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Recent Meals */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span className="flex items-center">
                  <Apple className="mr-2 h-5 w-5 text-green-600" />
                  Letzte Mahlzeiten
                </span>
                <Badge variant="secondary">{ernaehrung.length} gesamt</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {ernaehrung
                  .sort((a, b) => new Date(b.fields.datum).getTime() - new Date(a.fields.datum).getTime())
                  .slice(0, 5)
                  .map((meal) => (
                    <div
                      key={meal.record_id}
                      className="flex items-center justify-between p-3 rounded-lg bg-gray-50 hover:bg-gray-100 transition"
                    >
                      <div>
                        <p className="font-medium">
                          {meal.fields.mahlzeit_typ.charAt(0).toUpperCase() + meal.fields.mahlzeit_typ.slice(1).replace('_', ' ')}
                        </p>
                        <p className="text-sm text-gray-500">
                          {format(new Date(meal.fields.datum), 'dd.MM.yyyy', { locale: de })}
                        </p>
                        {meal.fields.beschreibung && (
                          <p className="text-xs text-gray-400 mt-1 truncate max-w-[200px]">
                            {meal.fields.beschreibung}
                          </p>
                        )}
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-medium">{meal.fields.kalorien} kcal</p>
                        <p className="text-xs text-gray-500">{meal.fields.protein}g Protein</p>
                      </div>
                    </div>
                  ))}
                {ernaehrung.length === 0 && (
                  <div className="text-center py-8 text-gray-500">
                    Noch keine Mahlzeiten erfasst
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Additional Stats */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <Activity className="mr-2 h-5 w-5 text-blue-600" />
              Gesamtstatistiken
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
              <div className="text-center">
                <p className="text-3xl font-bold text-blue-600">{workouts.filter(w => !w.fields.rest_day).length}</p>
                <p className="text-sm text-gray-600 mt-1">Workouts gesamt</p>
              </div>
              <div className="text-center">
                <p className="text-3xl font-bold text-green-600">{ernaehrung.length}</p>
                <p className="text-sm text-gray-600 mt-1">Mahlzeiten gesamt</p>
              </div>
              <div className="text-center">
                <p className="text-3xl font-bold text-purple-600">{uebungen.length}</p>
                <p className="text-sm text-gray-600 mt-1">Übungen verfügbar</p>
              </div>
              <div className="text-center">
                <p className="text-3xl font-bold text-orange-600">
                  {(stats.totalVolume / 1000).toFixed(1)}t
                </p>
                <p className="text-sm text-gray-600 mt-1">Gesamt bewegt</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
