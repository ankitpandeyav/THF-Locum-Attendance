import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import type { AttendanceCorrection, AttendanceReportRow } from "@/types/database";
import { formatDate, formatTime, monthName } from "@/utils/format";

const HEADER_FILL: ExcelJS.FillPattern = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF0B4F9C" },
};

const HEADER_FONT: Partial<ExcelJS.Font> = {
  bold: true,
  color: { argb: "FFFFFFFF" },
  size: 11,
};

function styleHeaderRow(sheet: ExcelJS.Worksheet) {
  const row = sheet.getRow(1);
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.alignment = { vertical: "middle", horizontal: "center" };
  });
  row.height = 24;
  sheet.views = [{ state: "frozen", ySplit: 1 }];
}

function autoFitColumns(sheet: ExcelJS.Worksheet) {
  sheet.columns.forEach((col) => {
    let max = 14;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      const len = String(cell.value ?? "").length;
      if (len + 4 > max) max = Math.min(len + 4, 42);
    });
    col.width = max;
  });
}

function correctionStatusForRow(
  row: AttendanceReportRow,
  correctionsByAssignment: Map<string, AttendanceCorrection[]>,
): string {
  const list = correctionsByAssignment.get(row.assignment_id) ?? [];
  if (list.length === 0) return row.has_pending_correction ? "Pending" : "None";
  return list[0].status.toUpperCase();
}

function dailyColumns() {
  return [
    { header: "Locum ID", key: "locum_id" },
    { header: "Staff Name", key: "staff_name" },
    { header: "Project", key: "project_name" },
    { header: "District", key: "district_name" },
    { header: "Block", key: "block_name" },
    { header: "Village", key: "village_name" },
    { header: "MMU Vehicle", key: "mmu_vehicle_number" },
    { header: "Attendance Date", key: "attendance_date" },
    { header: "IN Time", key: "in_time" },
    { header: "OUT Time", key: "out_time" },
    { header: "Working Hours", key: "working_hours" },
    { header: "IN Latitude", key: "in_lat" },
    { header: "IN Longitude", key: "in_lng" },
    { header: "OUT Latitude", key: "out_lat" },
    { header: "OUT Longitude", key: "out_lng" },
    { header: "IN Selfie URL", key: "in_selfie" },
    { header: "OUT Selfie URL", key: "out_selfie" },
    { header: "GPS Status", key: "gps_status" },
    { header: "Attendance Status", key: "attendance_status" },
    { header: "Correction Status", key: "correction_status" },
  ];
}

function toDailyRow(
  row: AttendanceReportRow,
  correctionsByAssignment: Map<string, AttendanceCorrection[]>,
  signedSelfies: Record<string, { inUrl?: string; outUrl?: string }>,
) {
  const urls = signedSelfies[row.attendance_id] ?? {};
  return {
    locum_id: row.locum_id,
    staff_name: row.staff_name,
    project_name: row.project_name,
    district_name: row.district_name ?? "—",
    block_name: row.block_name ?? "—",
    village_name: row.village_name ?? "—",
    mmu_vehicle_number: row.mmu_vehicle_number ?? "—",
    attendance_date: formatDate(row.attendance_date),
    in_time: formatTime(row.effective_in_at),
    out_time: formatTime(row.effective_out_at),
    working_hours: row.working_hours ?? 0,
    in_lat: row.original_in_lat ?? "—",
    in_lng: row.original_in_lng ?? "—",
    out_lat: row.original_out_lat ?? "—",
    out_lng: row.original_out_lng ?? "—",
    in_selfie: urls.inUrl ?? "—",
    out_selfie: urls.outUrl ?? "—",
    gps_status: row.original_in_gps_status ?? "unavailable",
    attendance_status: row.attendance_status.toUpperCase(),
    correction_status: correctionStatusForRow(row, correctionsByAssignment),
  };
}

export async function exportIndividualLocumReport(params: {
  month: number;
  year: number;
  rows: AttendanceReportRow[];
  corrections: AttendanceCorrection[];
  locumIdLabel: string;
  signedSelfies?: Record<string, { inUrl?: string; outUrl?: string }>;
}) {
  const { month, year, rows, corrections, locumIdLabel, signedSelfies = {} } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = "The Hans Foundation — THF Locum Attendance";
  wb.created = new Date();

  const correctionsByAssignment = new Map<string, AttendanceCorrection[]>();
  corrections.forEach((c) => {
    const arr = correctionsByAssignment.get(c.assignment_id) ?? [];
    arr.push(c);
    correctionsByAssignment.set(c.assignment_id, arr);
  });

  const approvedRows = rows.filter((r) => r.attendance_status === "approved");
  const totalApprovedHours = approvedRows.reduce((s, r) => s + Number(r.working_hours ?? 0), 0);
  const exceptionRows = rows.filter((r) => r.attendance_status === "exception");

  const summarySheet = wb.addWorksheet("Monthly Summary");
  summarySheet.columns = [
    { header: "Metric", key: "metric" },
    { header: "Value", key: "value" },
  ];
  summarySheet.addRows([
    { metric: "Organization", value: "The Hans Foundation (THF)" },
    { metric: "Locum ID", value: locumIdLabel },
    { metric: "Report Period", value: `${monthName(month)} ${year}` },
    { metric: "Total Recorded Days", value: rows.length },
    { metric: "Approved Working Days", value: approvedRows.length },
    { metric: "Total Approved Working Hours", value: Number(totalApprovedHours.toFixed(2)) },
    { metric: "Exception Records", value: exceptionRows.length },
    { metric: "Pending Corrections (Excluded from Approved)", value: corrections.filter((c) => c.status === "pending").length },
    { metric: "Rejected Corrections (Excluded from Approved)", value: corrections.filter((c) => c.status === "rejected").length },
    { metric: "Selfie Link Expiry", value: "Signed URLs valid for 7 days" },
    { metric: "Generated At", value: new Date().toISOString() },
  ]);
  styleHeaderRow(summarySheet);
  autoFitColumns(summarySheet);

  const dailySheet = wb.addWorksheet("Daily Attendance");
  dailySheet.columns = dailyColumns();
  dailySheet.addRows(rows.map((r) => toDailyRow(r, correctionsByAssignment, signedSelfies)));
  styleHeaderRow(dailySheet);
  autoFitColumns(dailySheet);

  const corrSheet = wb.addWorksheet("Correction History");
  corrSheet.columns = [
    { header: "Date", key: "date" },
    { header: "Type", key: "type" },
    { header: "Original IN", key: "orig_in" },
    { header: "Proposed IN", key: "prop_in" },
    { header: "Original OUT", key: "orig_out" },
    { header: "Proposed OUT", key: "prop_out" },
    { header: "Status", key: "status" },
    { header: "Reason", key: "reason" },
    { header: "Review Remarks", key: "remarks" },
  ];
  corrSheet.addRows(
    corrections.map((c) => ({
      date: formatDate(c.attendance_date),
      type: c.correction_type,
      orig_in: formatTime(c.original_in_at),
      prop_in: formatTime(c.proposed_in_at),
      orig_out: formatTime(c.original_out_at),
      prop_out: formatTime(c.proposed_out_at),
      status: c.status.toUpperCase(),
      reason: c.reason,
      remarks: c.review_remarks ?? "—",
    })),
  );
  styleHeaderRow(corrSheet);
  autoFitColumns(corrSheet);

  const excSheet = wb.addWorksheet("Exceptions");
  excSheet.columns = [
    { header: "Attendance Date", key: "attendance_date" },
    { header: "IN Lat", key: "in_lat" },
    { header: "IN Lng", key: "in_lng" },
    { header: "OUT Lat", key: "out_lat" },
    { header: "OUT Lng", key: "out_lng" },
    { header: "Offline", key: "offline" },
    { header: "Exception Reasons", key: "reasons" },
    { header: "Review Remarks", key: "remarks" },
  ];
  excSheet.addRows(
    exceptionRows.map((r) => ({
      attendance_date: formatDate(r.attendance_date),
      in_lat: r.original_in_lat ?? "—",
      in_lng: r.original_in_lng ?? "—",
      out_lat: r.original_out_lat ?? "—",
      out_lng: r.original_out_lng ?? "—",
      offline: r.is_offline_submitted ? "Yes" : "No",
      reasons: (r.exception_reasons ?? []).join(", "),
      remarks: r.review_remarks ?? "—",
    })),
  );
  styleHeaderRow(excSheet);
  autoFitColumns(excSheet);

  const fileName = `THF_Locum_Attendance_${locumIdLabel}_${monthName(month)}_${year}.xlsx`;
  const buffer = await wb.xlsx.writeBuffer();
  saveAs(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), fileName);
  return { fileName, rowCount: rows.length };
}

export async function exportConsolidatedProjectReport(params: {
  month: number;
  year: number;
  projectLabel: string;
  rows: AttendanceReportRow[];
  corrections: AttendanceCorrection[];
  signedSelfies?: Record<string, { inUrl?: string; outUrl?: string }>;
}) {
  const { month, year, projectLabel, rows, corrections, signedSelfies = {} } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = "The Hans Foundation — THF Locum Attendance";
  wb.created = new Date();

  const correctionsByAssignment = new Map<string, AttendanceCorrection[]>();
  corrections.forEach((c) => {
    const arr = correctionsByAssignment.get(c.assignment_id) ?? [];
    arr.push(c);
    correctionsByAssignment.set(c.assignment_id, arr);
  });

  const approvedRows = rows.filter((r) => r.attendance_status === "approved");
  const exceptionRows = rows.filter((r) => r.attendance_status === "exception");
  const rejectedRows = rows.filter((r) => r.attendance_status === "rejected");
  const offlineRows = rows.filter((r) => r.is_offline_submitted);

  const pSummary = wb.addWorksheet("Project Summary");
  pSummary.columns = [
    { header: "Metric", key: "metric" },
    { header: "Value", key: "value" },
  ];
  pSummary.addRows([
    { metric: "Organization", value: "The Hans Foundation (THF)" },
    { metric: "Project", value: projectLabel },
    { metric: "Period", value: `${monthName(month)} ${year}` },
    { metric: "Total Attendance Records", value: rows.length },
    { metric: "Approved Attendance Days", value: approvedRows.length },
    { metric: "Pending Exceptions", value: exceptionRows.length },
    { metric: "Rejected Records", value: rejectedRows.length },
    { metric: "Offline Submissions", value: offlineRows.length },
    {
      metric: "Total Approved Working Hours",
      value: Number(approvedRows.reduce((s, r) => s + Number(r.working_hours ?? 0), 0).toFixed(2)),
    },
    { metric: "Pending Corrections (NOT counted as approved)", value: corrections.filter((c) => c.status === "pending").length },
    { metric: "Selfie Link Expiry", value: "Signed URLs valid for 7 days" },
    { metric: "Generated At", value: new Date().toISOString() },
  ]);
  styleHeaderRow(pSummary);
  autoFitColumns(pSummary);

  const locumMap = new Map<
    string,
    { locum_id: string; name: string; project: string; approved: number; exceptions: number; rejected: number; hours: number; offline: number }
  >();
  rows.forEach((r) => {
    const entry = locumMap.get(r.staff_id) ?? {
      locum_id: r.locum_id,
      name: r.staff_name,
      project: r.project_name,
      approved: 0,
      exceptions: 0,
      rejected: 0,
      hours: 0,
      offline: 0,
    };
    if (r.attendance_status === "approved") {
      entry.approved += 1;
      entry.hours += Number(r.working_hours ?? 0);
    } else if (r.attendance_status === "exception") {
      entry.exceptions += 1;
    } else if (r.attendance_status === "rejected") {
      entry.rejected += 1;
    }
    if (r.is_offline_submitted) entry.offline += 1;
    locumMap.set(r.staff_id, entry);
  });

  const locumSheet = wb.addWorksheet("Locum-wise Summary");
  locumSheet.columns = [
    { header: "Locum ID", key: "locum_id" },
    { header: "Staff Name", key: "name" },
    { header: "Project", key: "project" },
    { header: "Approved Days", key: "approved" },
    { header: "Approved Hours", key: "hours" },
    { header: "Exceptions", key: "exceptions" },
    { header: "Rejected", key: "rejected" },
    { header: "Offline Entries", key: "offline" },
  ];
  locumSheet.addRows(
    Array.from(locumMap.values()).map((e) => ({ ...e, hours: Number(e.hours.toFixed(2)) })),
  );
  styleHeaderRow(locumSheet);
  autoFitColumns(locumSheet);

  const dailySheet = wb.addWorksheet("Daily Attendance");
  dailySheet.columns = dailyColumns();
  dailySheet.addRows(rows.map((r) => toDailyRow(r, correctionsByAssignment, signedSelfies)));
  styleHeaderRow(dailySheet);
  autoFitColumns(dailySheet);

  const corrSheet = wb.addWorksheet("Corrections");
  corrSheet.columns = [
    { header: "Date", key: "date" },
    { header: "Type", key: "type" },
    { header: "Status", key: "status" },
    { header: "Requested By Role", key: "role" },
    { header: "Reason", key: "reason" },
    { header: "Review Remarks", key: "remarks" },
  ];
  corrSheet.addRows(
    corrections.map((c) => ({
      date: formatDate(c.attendance_date),
      type: c.correction_type,
      status: c.status.toUpperCase(),
      role: c.requested_by_role,
      reason: c.reason,
      remarks: c.review_remarks ?? "—",
    })),
  );
  styleHeaderRow(corrSheet);
  autoFitColumns(corrSheet);

  const gpsSheet = wb.addWorksheet("GPS Coordinates Log");
  gpsSheet.columns = [
    { header: "Locum ID", key: "locum_id" },
    { header: "Staff Name", key: "staff_name" },
    { header: "Date", key: "date" },
    { header: "Village", key: "village" },
    { header: "IN Latitude", key: "in_lat" },
    { header: "IN Longitude", key: "in_lng" },
    { header: "OUT Latitude", key: "out_lat" },
    { header: "OUT Longitude", key: "out_lng" },
    { header: "GPS Status", key: "gps_status" },
  ];
  gpsSheet.addRows(
    rows.map((r) => ({
      locum_id: r.locum_id,
      staff_name: r.staff_name,
      date: formatDate(r.attendance_date),
      village: r.village_name ?? "—",
      in_lat: r.original_in_lat ?? "—",
      in_lng: r.original_in_lng ?? "—",
      out_lat: r.original_out_lat ?? "—",
      out_lng: r.original_out_lng ?? "—",
      gps_status: r.original_in_gps_status ?? "unavailable",
    })),
  );
  styleHeaderRow(gpsSheet);
  autoFitColumns(gpsSheet);

  const appSheet = wb.addWorksheet("Approval Status");
  appSheet.columns = [
    { header: "Locum ID", key: "locum_id" },
    { header: "Staff Name", key: "staff_name" },
    { header: "Date", key: "date" },
    { header: "Attendance Status", key: "status" },
    { header: "Approval Mode", key: "mode" },
    { header: "Offline", key: "offline" },
    { header: "Correction Version", key: "version" },
    { header: "Review Remarks", key: "remarks" },
  ];
  appSheet.addRows(
    rows.map((r) => ({
      locum_id: r.locum_id,
      staff_name: r.staff_name,
      date: formatDate(r.attendance_date),
      status: r.attendance_status.toUpperCase(),
      mode: r.approval_mode ?? "—",
      offline: r.is_offline_submitted ? "Yes" : "No",
      version: r.correction_version,
      remarks: r.review_remarks ?? "—",
    })),
  );
  styleHeaderRow(appSheet);
  autoFitColumns(appSheet);

  const fileName = `THF_Project_Attendance_${monthName(month)}_${year}.xlsx`;
  const buffer = await wb.xlsx.writeBuffer();
  saveAs(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), fileName);
  return { fileName, rowCount: rows.length };
}

export async function parseExcelRows(file: File): Promise<Record<string, string>[]> {
  const wb = new ExcelJS.Workbook();
  const buffer = await file.arrayBuffer();
  await wb.xlsx.load(buffer);
  const sheet = wb.worksheets[0];
  if (!sheet) return [];

  const headers: string[] = [];
  sheet.getRow(1).eachCell((cell, colNum) => {
    headers[colNum] = String(cell.value ?? "").trim().toLowerCase().replace(/\s+/g, "_");
  });

  const rows: Record<string, string>[] = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const obj: Record<string, string> = {};
    let hasValue = false;
    row.eachCell((cell, colNum) => {
      const key = headers[colNum];
      if (!key) return;
      const val = String(cell.value ?? "").trim();
      if (val) hasValue = true;
      obj[key] = val;
    });
    if (hasValue) rows.push(obj);
  });
  return rows;
}
