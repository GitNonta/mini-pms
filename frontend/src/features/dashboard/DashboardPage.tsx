import { Link } from 'react-router-dom'
import { useReservations, useRooms } from '../../api/queries'
import { useCreateBooking } from '../../components/CreateBooking'
import ChannelMixCard from '../../components/ChannelMixCard'
import PageHeader from '../../components/PageHeader'
import { DashboardIcon, RefreshIcon, RoomsIcon } from '../../components/icons'
import { EmptyState, ErrorState, LoadingState } from '../../components/states'
import { monthBounds, summarizeDashboard } from '../../lib/dashboard'
import { addDays, formatDate, todayAtHotel } from '../../lib/date'
import {
  ArrivalsPreviewCard,
  AttentionAndActionsCard,
  HousekeepingReadinessCard,
  KpiCardsRow,
  OccupancyForecastCard,
  RoomTypeBreakdownCard,
} from './DashboardCards'

export default function DashboardPage() {
  const today = todayAtHotel()
  const { monthStart, nextMonthStart } = monthBounds(today)
  const forecastEnd = addDays(today, 7)
  const queryTo = forecastEnd > nextMonthStart ? forecastEnd : nextMonthStart

  const roomsQuery = useRooms()
  const reservationsQuery = useReservations({ from: monthStart, to: queryTo })
  const openCreate = useCreateBooking()

  const isFetching = roomsQuery.isFetching || reservationsQuery.isFetching
  const refreshAll = () => {
    void roomsQuery.refetch()
    void reservationsQuery.refetch()
  }

  const renderContent = () => {
    if (roomsQuery.error) {
      return (
        <div className="card">
          <ErrorState error={roomsQuery.error} onRetry={refreshAll} />
        </div>
      )
    }

    if (reservationsQuery.error) {
      return (
        <div className="card">
          <ErrorState error={reservationsQuery.error} onRetry={refreshAll} />
        </div>
      )
    }

    if (!roomsQuery.data || !reservationsQuery.data) {
      return (
        <div className="card">
          <LoadingState label="กำลังโหลดข้อมูลภาพรวม" />
        </div>
      )
    }

    if (roomsQuery.data.length === 0) {
      return (
        <div className="card">
          <EmptyState title="ยังไม่มีข้อมูลห้องพักในระบบ">
            ตรวจสอบการตั้งค่าข้อมูลห้องพักเริ่มต้นก่อนใช้งานแดชบอร์ด
          </EmptyState>
        </div>
      )
    }

    const summary = summarizeDashboard({
      rooms: roomsQuery.data,
      reservations: reservationsQuery.data,
      today,
    })
    const roomsById = new Map(roomsQuery.data.map((room) => [room.id, room]))

    return (
      <>
        <KpiCardsRow summary={summary} />

        <ChannelMixCard
          id="dashboard-channel-mix-heading"
          title="สัดส่วนรายได้แยกตามช่องทาง"
          subtitle={`${summary.monthly.monthLabel} · แสดงสัดส่วนรายได้ค่าห้องจากทุกช่องทางการจอง (ตัดแบ่งคืนข้ามเดือนอัตโนมัติ)`}
          primaryColumnLabel="รายได้ในเดือนนี้"
          totalAmount={summary.monthly.revenue}
          emptyMessage="ยังไม่มีรายการจองในเดือนนี้"
          items={summary.bySource.map((row) => ({
            source: row.source,
            count: row.reservationCount,
            countLabel: 'รายการ',
            primaryAmount: row.revenue,
            sharePct: row.sharePct,
            secondaryText: `${row.nightsSold.toLocaleString()} คืน`,
          }))}
        />

        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <HousekeepingReadinessCard summary={summary} />
          <OccupancyForecastCard forecast={summary.forecast7Days} />
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <RoomTypeBreakdownCard byRoomType={summary.byRoomType} />
          <ArrivalsPreviewCard arrivals={summary.arrivalsToday} roomsById={roomsById} />
          <AttentionAndActionsCard
            roomsNeedingCleaning={summary.roomsNeedingCleaning}
            onCreateBooking={openCreate}
          />
        </div>
      </>
    )
  }

  return (
    <section aria-labelledby="dashboard-title">
      <PageHeader
        id="dashboard-title"
        title="แดชบอร์ดรวม"
        icon={<DashboardIcon size={20} />}
        subtitle={`ภาพรวมห้องพัก การจอง และงานแม่บ้าน · วันนี้ ${formatDate(today)}`}
        actions={
          <>
            <button type="button" onClick={refreshAll} disabled={isFetching} className="btn btn-quiet">
              <RefreshIcon size={15} className={isFetching ? 'animate-spin' : undefined} />
              รีเฟรช
            </button>
            <Link to="/" className="btn btn-quiet">
              <RoomsIcon size={15} />
              ตารางห้อง
            </Link>
          </>
        }
      />

      {renderContent()}
    </section>
  )
}
