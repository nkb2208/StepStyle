<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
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

        try {
            Schema::table('donhang', function (Blueprint $table) {
                $table->unique(['ma_nguoi_dung', 'idempotency_key'], 'uq_donhang_user_idempotency');
            });
        } catch (\Throwable $e) {
        }
    }

    public function down(): void
    {
        if (!Schema::hasTable('donhang')) {
            return;
        }

        try {
            Schema::table('donhang', function (Blueprint $table) {
                $table->dropUnique('uq_donhang_user_idempotency');
            });
        } catch (\Throwable $e) {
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
};
