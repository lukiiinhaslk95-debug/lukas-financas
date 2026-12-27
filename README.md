# Lukas Pro

App instalável (PWA) para registrar ganhos, despesas, quilometragem, combustível e metas diárias. Os dados são armazenados localmente no aparelho; use o backup JSON nas configurações para transferi-los ou guardá-los.

Na Análise Rápida, alterne entre gráficos de pizza para ganhos e gastos e barras para quilometragem. Toque nas fatias ou na legenda para ver os valores.

No abastecimento, informe os litros e o preço por litro para calcular o total automaticamente. O último preço informado fica salvo no aparelho para os próximos lançamentos, mas pode ser alterado.

O painel de metas mostra os dias da semana em que a meta diária foi atingida e acompanha o lucro acumulado e a meta do mês.

O consumo da AZ160 é estimado pelos quilômetros lançados usando 31,5 km/L (média de 28–35 km/L). Os litros comprados são usados apenas para calcular o preço médio do combustível, sem distorcer o consumo estimado.

## Publicação

O GitHub Actions publica o site no GitHub Pages automaticamente a cada alteração na branch `main`.

## Instalação

- **Android:** abra o site no Chrome e selecione **Instalar app** ou **Adicionar à tela inicial**.
- **iPhone:** abra no Safari, toque em **Compartilhar** e selecione **Adicionar à Tela de Início**.

O app e suas dependências visuais são servidos localmente e continuam funcionando offline após o primeiro carregamento.
