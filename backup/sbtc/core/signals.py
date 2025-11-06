from django.db.models.signals import post_delete
from django.dispatch import receiver
from .models import UserAsset


@receiver(post_delete, sender=UserAsset)
def recalculate_user_stats_on_asset_delete(sender, instance, **kwargs):
    """Пересчитываем характеристики пользователя при удалении ассета через QuerySet"""
    user = instance.user
    asset_hash = instance.asset_hash
    
    # Удаляем hash из nft_string
    if user.nft_string:
        nft_list = user.nft_string.split(";")
        nft_list = [h for h in nft_list if h.strip() != asset_hash]
        user.nft_string = ";".join(nft_list)
    
    # Пересчитываем характеристики от всех оставшихся ассетов
    from .models import UserAsset, NFTDatabase
    all_assets = UserAsset.objects.filter(user=user, status='success')
    total_mining_speed = 0
    total_farm_consumption = 0
    total_mining_farm_speed = 0
    
    for asset in all_assets:
        asset_nft = NFTDatabase.objects.filter(nft=asset.asset_hash).first()
        if asset_nft:
            total_mining_speed += asset_nft.mining_speed_tbtc
            total_farm_consumption += asset_nft.consumption_kw
            total_mining_farm_speed += asset_nft.hashrate / 1000  # Gh/s
    
    user.total_mining_speed = total_mining_speed
    user.total_farm_consumption = total_farm_consumption
    user.mining_farm_speed = total_mining_farm_speed
    user.save(update_fields=['nft_string', 'total_mining_speed', 'total_farm_consumption', 'mining_farm_speed'])
    import logging
    logging.info(f"Signal: Recalculated user {user.user_id} stats after UserAsset delete: mining_speed={total_mining_speed}, consumption={total_farm_consumption}")
