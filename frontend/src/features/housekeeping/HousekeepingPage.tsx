import { useState } from "react";
import { HOUSEKEEPING_POLL_MS, useHousekeepingRooms } from "../../api/queries";
import type { HousekeepingRoom, RoomTypeCode } from "../../api/types";
import PageHeader from "../../components/PageHeader";
import {
  BanIcon,
  BedIcon,
  BrushIcon,
  CheckIcon,
  ClockIcon,
  WarningIcon,
  XIcon,
} from "../../components/icons";
import { EmptyState, ErrorState, LoadingState } from "../../components/states";
import { formatTimeAtHotel } from "../../lib/date";
import RoomMap from "./RoomMap";
import RoomRow from "./RoomRow";

const NEEDS_WORK = (room: HousekeepingRoom) =>
  room.operationalStatus === "ACTIVE" && room.housekeepingStatus !== "CLEAN";

function Stat({
  icon: Icon,
  value,
  label,
  tint,
}: {
  icon: typeof BedIcon;
  value: number;
  label: string;
  tint: string;
}) {
  return (
    <div className="card flex items-center gap-3 p-4">
      <span
        className={`grid size-12 shrink-0 place-items-center rounded-xl border ${tint}`}
      >
        <Icon size={22} />
      </span>
      <span className="min-w-0">
        <span className="block text-[28px] font-semibold leading-none tracking-tight tabular-nums">
          {value}
        </span>
        <span className="mt-1.5 block truncate text-[12.5px] text-ink-soft">
          {label}
        </span>
      </span>
    </div>
  );
}

export default function HousekeepingPage() {
  const query = useHousekeepingRooms();
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState("");
  const [type, setType] = useState<"all" | RoomTypeCode>("all");
  const rooms = query.data;
  const done = (message: string) => {
    setProblem("");
    setNotice(message);
  };
  const failed = (message: string) => {
    setNotice("");
    setProblem(message);
  };

  const all = rooms ?? [];
  const types = [
    ...new Map(all.map((r) => [r.roomType.code, r.roomType.name])).entries(),
  ];
  const shown =
    type === "all" ? all : all.filter((r) => r.roomType.code === type);
  const work = shown.filter(NEEDS_WORK);
  const stats = {
    total: all.length,
    ready: all.filter(
      (r) =>
        r.operationalStatus === "ACTIVE" && r.housekeepingStatus === "CLEAN",
    ).length,
    pending: all.filter(NEEDS_WORK).length,
    off: all.filter((r) => r.operationalStatus === "OUT_OF_SERVICE").length,
  };

  return (
    <section aria-labelledby="hk-title">
      <PageHeader
        id="hk-title"
        title="งานแม่บ้าน"
        icon={<BrushIcon size={26} />}
        iconTone="soft"
        subtitle={
          <>
            ตรวจสอบสถานะห้อง และยืนยันการทำความสะอาด
            {query.dataUpdatedAt > 0 && (
              <>
                {" "}
                · โหลดล่าสุด{" "}
                {formatTimeAtHotel(
                  new Date(query.dataUpdatedAt).toISOString(),
                  true,
                )}{" "}
                น.
              </>
            )}
          </>
        }
        actions={
          <span className="chip cursor-default text-ink-soft">
            <ClockIcon size={13} />
            อัปเดตทุก {HOUSEKEEPING_POLL_MS / 1000} วินาที
          </span>
        }
      />

      {problem && (
        <p
          role="alert"
          className="mb-3 rounded-lg border border-danger/25 bg-danger-soft p-3 text-sm font-medium text-danger"
        >
          {problem}
        </p>
      )}

      {query.error && rooms && (
        <p
          role="alert"
          className="mb-3 rounded-lg border border-warn/25 bg-warn-soft p-3 text-sm font-medium text-warn"
        >
          โหลดข้อมูลล่าสุดไม่สำเร็จ กำลังแสดงข้อมูลเดิมและจะลองใหม่อัตโนมัติ
        </p>
      )}

      {query.error && !rooms ? (
        <div className="card">
          <ErrorState
            error={query.error}
            onRetry={() => void query.refetch()}
          />
        </div>
      ) : !rooms ? (
        <div className="card">
          <LoadingState label="กำลังโหลดงานแม่บ้าน" />
        </div>
      ) : rooms.length === 0 ? (
        <div className="card">
          <EmptyState title="ยังไม่มีข้อมูลห้อง">
            ตรวจสอบว่า seed ห้องพักในฐานข้อมูลแล้ว
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <Stat
              icon={BedIcon}
              value={stats.total}
              label="ห้องทั้งหมด"
              tint="border-info/20 bg-info-soft text-info"
            />
            <Stat
              icon={CheckIcon}
              value={stats.ready}
              label="พร้อมเข้าพัก"
              tint="border-ok/20 bg-ok-soft text-ok"
            />
            <Stat
              icon={BrushIcon}
              value={stats.pending}
              label="รอทำความสะอาด"
              tint="border-warn/20 bg-warn-soft text-warn"
            />
            <Stat
              icon={BanIcon}
              value={stats.off}
              label="ปิดปรับปรุง"
              tint="border-past-ink/20 bg-past text-past-ink"
            />
          </div>

          <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                        <div className="min-w-0 space-y-3">
              <section aria-labelledby="hk-work" className="card min-w-0 overflow-hidden">
                <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
                  <WarningIcon size={16} className="shrink-0 text-warn" />
                  <h2 id="hk-work" className="text-sm font-semibold">
                    ห้องที่ต้องทำความสะอาด
                  </h2>
                  <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] font-medium text-ink-soft">
                    ({work.length} ห้อง)
                  </span>
                  <label className="ml-auto flex items-center gap-1.5 text-[11px] text-ink-mute">
                    <span className="sr-only">กรองตามประเภทห้อง</span>
                    <select
                      value={type}
                      onChange={(e) =>
                        setType(e.target.value as "all" | RoomTypeCode)
                      }
                      className="field h-8 w-auto cursor-pointer py-0 pr-7 text-xs"
                    >
                      <option value="all">ทุกประเภท</option>
                      {types.map(([code, name]) => (
                        <option key={code} value={code}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div
                  role="region"
                  aria-label="ตารางห้องที่ต้องทำความสะอาด"
                  tabIndex={0}
                  className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-brand"
                >
                  <table className="table-quiet hk-table w-full">
                    <caption className="sr-only">ห้องที่ต้องทำความสะอาด</caption>
                    <thead>
                      <tr>
                        <th scope="col">ห้อง</th>
                        <th scope="col">สถานะปัจจุบัน</th>
                        <th scope="col" className="hidden sm:table-cell">
                          เปลี่ยนสถานะเมื่อ
                        </th>
                        <th
                          scope="col"
                          className="whitespace-nowrap text-right"
                        >
                          การดำเนินการ
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {work.length === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="py-10 text-center text-[13px] text-ink-mute"
                          >
                            ไม่มีห้องที่ต้องทำความสะอาดในประเภทนี้
                          </td>
                        </tr>
                      ) : (
                        work.map((room) => (
                          <RoomRow
                            key={room.id}
                            room={room}
                            onDone={done}
                            onError={failed}
                          />
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <section
                aria-labelledby="hk-tips"
                className="rounded-card border border-info/20 bg-info-soft p-4"
              >
                <h2
                  id="hk-tips"
                  className="text-[13px] font-semibold text-info"
                >
                  คำแนะนำการใช้งาน
                </h2>
                <ul className="mt-2 space-y-1.5 text-[12px] leading-relaxed text-ink-soft">
                  <li className="flex gap-2">
                    <CheckIcon
                      size={13}
                      className="mt-0.5 shrink-0 text-info"
                    />
                    กด “เริ่มทำความสะอาด” แล้วจึง “ทำความสะอาดเสร็จ”
                    เพื่อให้ห้องเป็นพร้อมเข้าพัก ระบบไม่อนุญาตให้ข้ามขั้น
                  </li>
                  <li className="flex gap-2">
                    <CheckIcon
                      size={13}
                      className="mt-0.5 shrink-0 text-info"
                    />
                    แขกเช็คอินได้เมื่อห้องสะอาดและยังเปิดให้บริการ ถ้าทำไม่เสร็จให้กด “หยุดทำ”
                    เพื่อให้ห้องกลับไปรอทำความสะอาด
                  </li>
                </ul>
              </section>
            </div>

            <RoomMap rooms={shown} />
          </div>
        </>
      )}

      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-40 flex justify-end sm:inset-x-auto sm:bottom-5 sm:right-5"
      >
        {notice && (
          <p
            role="status"
            className="pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-lg border border-ok/25 bg-ok-soft px-3.5 py-2.5 text-[13px] font-medium text-ok shadow-lift"
          >
            <CheckIcon size={15} className="shrink-0" />
            <span className="flex-1">{notice}</span>
            <button
              type="button"
              onClick={() => setNotice("")}
              aria-label="ปิดข้อความ"
              className="shrink-0 rounded p-0.5 text-ok/70 transition-colors hover:text-ok"
            >
              <XIcon size={13} />
            </button>
          </p>
        )}
      </div>
    </section>
  );
}
