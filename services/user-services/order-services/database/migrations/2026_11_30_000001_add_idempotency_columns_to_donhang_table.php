<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const UNIQUE_INDEX_NAME = 'uq_donhang_user_idempotency';

    /**
     * Thêm cột idempotency_key, request_hash và ràng buộc UNIQUE (ma_nguoi_dung, idempotency_key)
     * vào bảng donhang. Kiểm tra sự tồn tại index một cách tường minh thay vì bỏ qua lỗi bằng try/catch.
     */
    public function up(): void
    {
        if (!Schema::hasTable('donhang')) {
            return;
        }

        Schema::table('donhang', function (Blueprint $table) {
            if (!Schema::hasColumn('donhang', 'idempotency_key')) {
                $table->string('idempotency_key', 100)->nullable()->after('ghi_chu');
            }

            if (!Schema::hasColumn('donhang', 'request_hash')) {
                $table->char('request_hash', 64)->nullable()->after('idempotency_key');
            }
        });

        if (!$this->uniqueIndexExists('donhang', self::UNIQUE_INDEX_NAME)) {
            Schema::table('donhang', function (Blueprint $table) {
                $table->unique(['ma_nguoi_dung', 'idempotency_key'], self::UNIQUE_INDEX_NAME);
            });
        }
    }

    public function down(): void
    {
        if (!Schema::hasTable('donhang')) {
            return;
        }

        if ($this->uniqueIndexExists('donhang', self::UNIQUE_INDEX_NAME)) {
            Schema::table('donhang', function (Blueprint $table) {
                $table->dropUnique(self::UNIQUE_INDEX_NAME);
            });
        }

        Schema::table('donhang', function (Blueprint $table) {
            if (Schema::hasColumn('donhang', 'request_hash')) {
                $table->dropColumn('request_hash');
            }

            if (Schema::hasColumn('donhang', 'idempotency_key')) {
                $table->dropColumn('idempotency_key');
            }
        });
    }

    private function uniqueIndexExists(string $table, string $indexName): bool
    {
        $driver = DB::getDriverName();

        if ($driver === 'mysql' || $driver === 'mariadb') {
            $rows = DB::select("SHOW INDEX FROM `{$table}` WHERE Key_name = ?", [$indexName]);
            return count($rows) > 0;
        }

        if ($driver === 'sqlite') {
            $rows = DB::select("PRAGMA index_list('{$table}')");
            foreach ($rows as $row) {
                if (($row->name ?? '') === $indexName) {
                    return true;
                }
            }
            return false;
        }

        return false;
    }
};
